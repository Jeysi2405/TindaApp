import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type {
  DayOfWeekIndex,
  DemandForecastRecord,
  ForecastModelSource,
  Product,
  ProductSalesAnalytics,
  RestockSuggestion,
  RestockUrgency,
} from '../types/models';
import { roundCurrency } from './id';
import {
  listProducts,
  restockProduct,
  type ApplyStockDeltaResult,
} from './inventoryService';
import { aggregateSalesHistory } from './salesAnalyticsService';

export const MIN_HISTORY_DAYS_FOR_LITERT = 14;
export const FORECAST_FEATURE_SIZE = 21;
export const DEFAULT_SAFETY_BUFFER_RATIO = 0.2;

/**
 * Pluggable inference backend interface satisfied by our Android LiteRT native
 * module (`TindaLiteRT`) as well as mock/test runners in Node.js unit tests.
 */
export interface LiteRtInferenceBackend {
  isAvailable(): Promise<boolean>;
  predictBatch(
    featureMap: Record<string, number[]>
  ): Promise<Record<string, number> | null>;
}

/**
 * Constructs the 21-float input tensor expected by `demand_forecaster.tflite`:
 * - [0..13] : daily unit sales over the last 14 days (oldest d-13 .. today d-0)
 * - [14..20]: day-of-week trend signals ((dow_multiplier - 1.0) * recentAvg)
 */
export function buildForecastFeatureVector(
  analytics: ProductSalesAnalytics
): number[] {
  const daily14 = analytics.dailySales14d.slice(0, 14);
  while (daily14.length < 14) {
    daily14.unshift(0);
  }

  const recentAvg =
    analytics.avgDaily7d > 0 ? analytics.avgDaily7d : analytics.avgDaily14d;
  const dowSignals = analytics.dayOfWeekTrends.map((trend) =>
    Number(((trend.multiplier - 1.0) * recentAvg).toFixed(4))
  );
  while (dowSignals.length < 7) {
    dowSignals.push(0);
  }

  return [...daily14, ...dowSignals.slice(0, 7)];
}

/**
 * Lightweight weighted moving average (WMA) fallback used for brand-new or
 * sparse-history products (< 14 days of sales history) or when native LiteRT
 * is unavailable.
 */
export function computeWeightedMovingAverage7d(
  analytics: ProductSalesAnalytics | undefined,
  lowStockThreshold: number
): number {
  if (!analytics || analytics.historySpanDays <= 0) {
    // Brand-new product with no sales history yet: conservative baseline
    return roundCurrency(Math.max(0, lowStockThreshold * 0.5));
  }

  const weightedDaily =
    0.55 * analytics.avgDaily7d +
    0.3 * analytics.avgDaily14d +
    0.15 * analytics.avgDaily30d;

  return roundCurrency(Math.max(0, weightedDaily * 7));
}

export function computeRestockRecommendation(params: {
  predicted7dDemand: number;
  currentStock: number;
  lowStockThreshold: number;
  costPrice: number;
  safetyBufferRatio?: number;
}): {
  recommendedRestockQty: number;
  estimatedRestockCost: number;
  daysOfStockLeft: number | null;
  urgency: RestockUrgency;
} {
  const {
    predicted7dDemand,
    currentStock,
    lowStockThreshold,
    costPrice,
    safetyBufferRatio = DEFAULT_SAFETY_BUFFER_RATIO,
  } = params;

  const targetStock = Math.max(
    Math.ceil(predicted7dDemand * (1 + safetyBufferRatio)),
    lowStockThreshold * 2
  );

  const shouldRecommend =
    predicted7dDemand > 0 || currentStock <= lowStockThreshold;
  const recommendedRestockQty = shouldRecommend
    ? Math.max(0, targetStock - currentStock)
    : 0;
  const estimatedRestockCost = roundCurrency(recommendedRestockQty * costPrice);

  const dailyDemand = predicted7dDemand / 7;
  const daysOfStockLeft =
    dailyDemand > 0.01
      ? Math.round((Math.max(0, currentStock) / dailyDemand) * 10) / 10
      : null;

  let urgency: RestockUrgency = 'OK';
  if (
    currentStock <= 0 ||
    (daysOfStockLeft !== null && daysOfStockLeft <= 2.0)
  ) {
    urgency = 'CRITICAL';
  } else if (
    currentStock <= lowStockThreshold ||
    (daysOfStockLeft !== null && daysOfStockLeft <= 4.0)
  ) {
    urgency = 'HIGH';
  } else if (recommendedRestockQty > 0) {
    urgency = 'MEDIUM';
  }

  return {
    recommendedRestockQty,
    estimatedRestockCost,
    daysOfStockLeft,
    urgency,
  };
}

const URGENCY_RANK: Record<RestockUrgency, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  OK: 3,
};

function sortSuggestionsByPriority(
  suggestions: RestockSuggestion[]
): RestockSuggestion[] {
  return [...suggestions].sort((a, b) => {
    const urgencyDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (urgencyDiff !== 0) return urgencyDiff;
    const qtyDiff = b.recommended_restock_qty - a.recommended_restock_qty;
    if (qtyDiff !== 0) return qtyDiff;
    return b.predicted_7d_demand - a.predicted_7d_demand;
  });
}

export interface RefreshForecastsResult {
  suggestions: RestockSuggestion[];
  litertCount: number;
  wmaFallbackCount: number;
  computedAt: string;
}

/**
 * Computes fresh 7-day demand forecasts for all products locally:
 * - Products with >= 14 days of sales history run through the LiteRT on-device
 *   model when available.
 * - Sparse/new products (< 14 days) cleanly fall back to Weighted Moving Average.
 * Persists results to SQLite `demand_forecasts` for 0ms reads.
 */
export async function refreshDemandForecasts(
  db: TransactionalDatabase,
  options?: {
    backend?: LiteRtInferenceBackend | null;
    referenceDate?: Date;
    safetyBufferRatio?: number;
  }
): Promise<RefreshForecastsResult> {
  const referenceDate = options?.referenceDate ?? new Date();
  const computedAt = referenceDate.toISOString();
  const safetyBufferRatio =
    options?.safetyBufferRatio ?? DEFAULT_SAFETY_BUFFER_RATIO;

  const [products, analyticsMap] = await Promise.all([
    listProducts(db),
    aggregateSalesHistory(db, { referenceDate }),
  ]);

  if (products.length === 0) {
    return {
      suggestions: [],
      litertCount: 0,
      wmaFallbackCount: 0,
      computedAt,
    };
  }

  // Partition eligible products (>= 14 days history) for batch LiteRT inference
  const eligibleFeatureMap: Record<string, number[]> = {};
  for (const product of products) {
    const analytics = analyticsMap.get(product.id);
    if (
      analytics &&
      analytics.historySpanDays >= MIN_HISTORY_DAYS_FOR_LITERT
    ) {
      eligibleFeatureMap[product.id] = buildForecastFeatureVector(analytics);
    }
  }

  let litertPredictions: Record<string, number> | null = null;
  if (
    options?.backend &&
    Object.keys(eligibleFeatureMap).length > 0 &&
    (await options.backend.isAvailable())
  ) {
    litertPredictions = await options.backend.predictBatch(eligibleFeatureMap);
  }

  let litertCount = 0;
  let wmaFallbackCount = 0;
  const computedSuggestions: RestockSuggestion[] = [];

  await runWriteTransaction(db, async (txn) => {
    for (const product of products) {
      const analytics = analyticsMap.get(product.id);
      const historyDays = analytics?.historySpanDays ?? 0;
      const rawLiteRt =
        historyDays >= MIN_HISTORY_DAYS_FOR_LITERT && litertPredictions
          ? litertPredictions[product.id]
          : undefined;

      let predicted7dDemand: number;
      let modelSource: ForecastModelSource;

      if (
        rawLiteRt !== undefined &&
        Number.isFinite(rawLiteRt) &&
        rawLiteRt >= 0
      ) {
        predicted7dDemand = roundCurrency(rawLiteRt);
        modelSource = 'LITERT';
        litertCount += 1;
      } else {
        predicted7dDemand = computeWeightedMovingAverage7d(
          analytics,
          product.low_stock_threshold
        );
        modelSource = 'WMA_FALLBACK';
        wmaFallbackCount += 1;
      }

      const rec = computeRestockRecommendation({
        predicted7dDemand,
        currentStock: product.current_stock,
        lowStockThreshold: product.low_stock_threshold,
        costPrice: product.cost_price,
        safetyBufferRatio,
      });

      const avg7 = analytics?.avgDaily7d ?? 0;
      const avg14 = analytics?.avgDaily14d ?? 0;
      const avg30 = analytics?.avgDaily30d ?? 0;
      const peakDow = analytics?.peakDayOfWeek ?? null;

      await txn.runAsync(
        `INSERT INTO demand_forecasts (
          product_id, predicted_7d_demand, recommended_restock_qty,
          estimated_restock_cost, model_source, history_days,
          avg_daily_7d, avg_daily_14d, avg_daily_30d,
          peak_day_of_week, computed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(product_id) DO UPDATE SET
          predicted_7d_demand = excluded.predicted_7d_demand,
          recommended_restock_qty = excluded.recommended_restock_qty,
          estimated_restock_cost = excluded.estimated_restock_cost,
          model_source = excluded.model_source,
          history_days = excluded.history_days,
          avg_daily_7d = excluded.avg_daily_7d,
          avg_daily_14d = excluded.avg_daily_14d,
          avg_daily_30d = excluded.avg_daily_30d,
          peak_day_of_week = excluded.peak_day_of_week,
          computed_at = excluded.computed_at`,
        product.id,
        predicted7dDemand,
        rec.recommendedRestockQty,
        rec.estimatedRestockCost,
        modelSource,
        historyDays,
        avg7,
        avg14,
        avg30,
        peakDow,
        computedAt
      );

      computedSuggestions.push({
        product_id: product.id,
        product_name: product.name,
        category: product.category,
        barcode: product.barcode,
        current_stock: product.current_stock,
        low_stock_threshold: product.low_stock_threshold,
        unit_price: product.unit_price,
        cost_price: product.cost_price,
        predicted_7d_demand: predicted7dDemand,
        recommended_restock_qty: rec.recommendedRestockQty,
        estimated_restock_cost: rec.estimatedRestockCost,
        model_source: modelSource,
        history_days: historyDays,
        avg_daily_7d: avg7,
        avg_daily_14d: avg14,
        avg_daily_30d: avg30,
        peak_day_of_week: peakDow,
        days_of_stock_left: rec.daysOfStockLeft,
        urgency: rec.urgency,
        computed_at: computedAt,
      });
    }
  });

  return {
    suggestions: sortSuggestionsByPriority(computedSuggestions),
    litertCount,
    wmaFallbackCount,
    computedAt,
  };
}

interface JoinedForecastRow extends DemandForecastRecord {
  product_name: string;
  category: string;
  barcode: string | null;
  current_stock: number;
  low_stock_threshold: number;
  unit_price: number;
  cost_price: number;
}

/**
 * Reads cached forecasts from local SQLite (`demand_forecasts` joined with
 * live `products`) and recomputes recommendation quantities against live
 * stock with 0ms latency.
 */
export async function listCachedRestockSuggestions(
  db: DatabaseExecutor
): Promise<RestockSuggestion[]> {
  const rows = await db.getAllAsync<JoinedForecastRow>(
    `SELECT
       f.product_id,
       f.predicted_7d_demand,
       f.recommended_restock_qty,
       f.estimated_restock_cost,
       f.model_source,
       f.history_days,
       f.avg_daily_7d,
       f.avg_daily_14d,
       f.avg_daily_30d,
       f.peak_day_of_week,
       f.computed_at,
       p.name AS product_name,
       p.category,
       p.barcode,
       p.current_stock,
       p.low_stock_threshold,
       p.unit_price,
       p.cost_price
     FROM demand_forecasts f
     INNER JOIN products p ON p.id = f.product_id`
  );

  const enriched: RestockSuggestion[] = rows.map((row) => {
    const rec = computeRestockRecommendation({
      predicted7dDemand: row.predicted_7d_demand,
      currentStock: row.current_stock,
      lowStockThreshold: row.low_stock_threshold,
      costPrice: row.cost_price,
    });

    return {
      ...row,
      peak_day_of_week:
        row.peak_day_of_week !== null
          ? (row.peak_day_of_week as DayOfWeekIndex)
          : null,
      recommended_restock_qty: rec.recommendedRestockQty,
      estimated_restock_cost: rec.estimatedRestockCost,
      days_of_stock_left: rec.daysOfStockLeft,
      urgency: rec.urgency,
    };
  });

  return sortSuggestionsByPriority(enriched);
}

/**
 * One-tap action from the Restock Suggestions screen:
 * 1. Commits an atomic commutative `+quantity` RESTOCK delta into `products`,
 *    `stock_movements`, and `outbox_mutations`.
 * 2. Updates the cached `demand_forecasts` row so the Restock List reflects
 *    the newly restocked level immediately.
 */
export async function markSuggestionAsRestocked(
  db: TransactionalDatabase,
  productId: string,
  restockQuantity: number
): Promise<ApplyStockDeltaResult> {
  const deltaResult = await restockProduct(db, productId, restockQuantity);

  const product = await db.getFirstAsync<Product>(
    'SELECT * FROM products WHERE id = ?',
    productId
  );
  const cached = await db.getFirstAsync<DemandForecastRecord>(
    'SELECT * FROM demand_forecasts WHERE product_id = ?',
    productId
  );

  if (product && cached) {
    const rec = computeRestockRecommendation({
      predicted7dDemand: cached.predicted_7d_demand,
      currentStock: product.current_stock,
      lowStockThreshold: product.low_stock_threshold,
      costPrice: product.cost_price,
    });

    await runWriteTransaction(db, async (txn) => {
      await txn.runAsync(
        `UPDATE demand_forecasts
         SET recommended_restock_qty = ?, estimated_restock_cost = ?
         WHERE product_id = ?`,
        rec.recommendedRestockQty,
        rec.estimatedRestockCost,
        productId
      );
    });
  }

  return deltaResult;
}
