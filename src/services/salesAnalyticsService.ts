import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type {
  DayOfWeekIndex,
  DayOfWeekTrend,
  Product,
  ProductSalesAnalytics,
} from '../types/models';
import { generateId, roundCurrency } from './id';
import { applyStockDeltaInTransaction } from './inventoryService';
import { enqueueOutboxMutation } from './outboxService';

export const DAY_OF_WEEK_LABELS: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

const MS_PER_DAY = 86_400_000;

interface DailyAggRow {
  product_id: string;
  sale_date: string;
  units_sold: number;
}

interface ProductSpanRow {
  product_id: string;
  earliest_date: string | null;
  latest_date: string | null;
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseUtcDateKey(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function addDaysUtc(base: Date, deltaDays: number): Date {
  return new Date(base.getTime() + deltaDays * MS_PER_DAY);
}

function diffDaysUtc(earlierKey: string, laterKey: string): number {
  const earlier = parseUtcDateKey(earlierKey).getTime();
  const later = parseUtcDateKey(laterKey).getTime();
  return Math.max(0, Math.floor((later - earlier) / MS_PER_DAY));
}

function roundMetric(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Aggregates daily unit sales per product across sliding 7-day, 14-day, and
 * 30-day windows plus day-of-week demand trends directly from local SQLite
 * (`sale_items` joined with `sales`, reconciled against `stock_movements`
 * where reason = 'SALE').
 *
 * Runs 100% offline with zero network dependency.
 */
export async function aggregateSalesHistory(
  db: DatabaseExecutor,
  options?: {
    productId?: string;
    referenceDate?: Date;
  }
): Promise<Map<string, ProductSalesAnalytics>> {
  const refDate = options?.referenceDate ?? new Date();
  const refDateKey = toUtcDateKey(refDate);
  const refDayStart = parseUtcDateKey(refDateKey);

  const window30StartKey = toUtcDateKey(addDaysUtc(refDayStart, -29));
  const window14StartKey = toUtcDateKey(addDaysUtc(refDayStart, -13));
  const window7StartKey = toUtcDateKey(addDaysUtc(refDayStart, -6));

  const productFilterSql = options?.productId ? 'WHERE p.id = ?' : '';
  const productFilterParams = options?.productId ? [options.productId] : [];

  const products = await db.getAllAsync<Pick<Product, 'id'>>(
    `SELECT p.id FROM products p ${productFilterSql}`,
    ...productFilterParams
  );

  // Query 1: Daily unit sales from `sale_items` joined with `sales`
  const saleItemWhere = options?.productId
    ? 'WHERE substr(s.created_at, 1, 10) BETWEEN ? AND ? AND si.product_id = ?'
    : 'WHERE substr(s.created_at, 1, 10) BETWEEN ? AND ?';
  const saleItemParams = options?.productId
    ? [window30StartKey, refDateKey, options.productId]
    : [window30StartKey, refDateKey];

  const saleItemDailyRows = await db.getAllAsync<DailyAggRow>(
    `SELECT
       si.product_id AS product_id,
       substr(s.created_at, 1, 10) AS sale_date,
       COALESCE(SUM(si.quantity), 0) AS units_sold
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     ${saleItemWhere}
     GROUP BY si.product_id, substr(s.created_at, 1, 10)`,
    ...saleItemParams
  );

  // Query 2: Daily unit outflows from `stock_movements` (reason = 'SALE')
  const movementWhere = options?.productId
    ? "WHERE reason = 'SALE' AND substr(created_at, 1, 10) BETWEEN ? AND ? AND product_id = ?"
    : "WHERE reason = 'SALE' AND substr(created_at, 1, 10) BETWEEN ? AND ?";
  const movementParams = options?.productId
    ? [window30StartKey, refDateKey, options.productId]
    : [window30StartKey, refDateKey];

  const movementDailyRows = await db.getAllAsync<DailyAggRow>(
    `SELECT
       product_id,
       substr(created_at, 1, 10) AS sale_date,
       COALESCE(SUM(ABS(delta_quantity)), 0) AS units_sold
     FROM stock_movements
     ${movementWhere}
     GROUP BY product_id, substr(created_at, 1, 10)`,
    ...movementParams
  );

  // Query 3: Full historical date span per product across both tables
  const spanSaleItemFilter = options?.productId
    ? 'WHERE si.product_id = ?'
    : '';
  const spanMovementFilter = options?.productId
    ? "WHERE reason = 'SALE' AND product_id = ?"
    : "WHERE reason = 'SALE'";
  const spanParams = options?.productId
    ? [options.productId, options.productId]
    : [];

  const spanRows = await db.getAllAsync<ProductSpanRow>(
    `SELECT
       product_id,
       MIN(sale_date) AS earliest_date,
       MAX(sale_date) AS latest_date
     FROM (
       SELECT si.product_id AS product_id, substr(s.created_at, 1, 10) AS sale_date
       FROM sale_items si
       INNER JOIN sales s ON s.id = si.sale_id
       ${spanSaleItemFilter}
       UNION ALL
       SELECT product_id, substr(created_at, 1, 10) AS sale_date
       FROM stock_movements
       ${spanMovementFilter}
     )
     GROUP BY product_id`,
    ...spanParams
  );

  // Reconcile sale_items and stock_movements per (product_id, date) using MAX
  // so correlated POS rows are never double-counted while standalone SALE
  // stock_movements are still respected.
  const dailyMapByProduct = new Map<string, Map<string, number>>();
  const recordDaily = (productId: string, dateKey: string, units: number) => {
    let byDate = dailyMapByProduct.get(productId);
    if (!byDate) {
      byDate = new Map<string, number>();
      dailyMapByProduct.set(productId, byDate);
    }
    const existing = byDate.get(dateKey) ?? 0;
    byDate.set(dateKey, Math.max(existing, units));
  };

  for (const row of saleItemDailyRows) {
    recordDaily(row.product_id, row.sale_date, Number(row.units_sold) || 0);
  }
  for (const row of movementDailyRows) {
    recordDaily(row.product_id, row.sale_date, Number(row.units_sold) || 0);
  }

  const spanByProduct = new Map<string, ProductSpanRow>();
  for (const row of spanRows) {
    spanByProduct.set(row.product_id, row);
  }

  // Precompute the 30-day calendar sequence and 14-day calendar sequence
  const calendar30: { dateKey: string; dayOfWeek: DayOfWeekIndex }[] = [];
  for (let offset = -29; offset <= 0; offset += 1) {
    const d = addDaysUtc(refDayStart, offset);
    calendar30.push({
      dateKey: toUtcDateKey(d),
      dayOfWeek: d.getUTCDay() as DayOfWeekIndex,
    });
  }

  const calendar14Keys = calendar30.slice(16).map((c) => c.dateKey);

  const result = new Map<string, ProductSalesAnalytics>();

  for (const prod of products) {
    const byDate = dailyMapByProduct.get(prod.id) ?? new Map<string, number>();
    const span = spanByProduct.get(prod.id);

    let totalUnits7d = 0;
    let totalUnits14d = 0;
    let totalUnits30d = 0;
    let activeSalesDays = 0;

    const dowTotals = [0, 0, 0, 0, 0, 0, 0];
    const dowCounts = [0, 0, 0, 0, 0, 0, 0];

    for (const day of calendar30) {
      const units = byDate.get(day.dateKey) ?? 0;
      totalUnits30d += units;
      if (day.dateKey >= window14StartKey) {
        totalUnits14d += units;
      }
      if (day.dateKey >= window7StartKey) {
        totalUnits7d += units;
      }
      if (units > 0) {
        activeSalesDays += 1;
      }

      // Only count days at or after the product's earliest sale for DOW averages
      if (span?.earliest_date && day.dateKey >= span.earliest_date) {
        dowTotals[day.dayOfWeek] += units;
        dowCounts[day.dayOfWeek] += 1;
      }
    }

    const historySpanDays = span?.earliest_date
      ? diffDaysUtc(span.earliest_date, refDateKey) + 1
      : 0;

    const denom7 = Math.min(7, Math.max(1, historySpanDays));
    const denom14 = Math.min(14, Math.max(1, historySpanDays));
    const denom30 = Math.min(30, Math.max(1, historySpanDays));

    const avgDaily7d =
      historySpanDays > 0 ? roundMetric(totalUnits7d / denom7) : 0;
    const avgDaily14d =
      historySpanDays > 0 ? roundMetric(totalUnits14d / denom14) : 0;
    const avgDaily30d =
      historySpanDays > 0 ? roundMetric(totalUnits30d / denom30) : 0;

    const dailySales14d = calendar14Keys.map((key) => byDate.get(key) ?? 0);

    let peakDayOfWeek: DayOfWeekIndex | null = null;
    let peakAvg = 0;

    const dayOfWeekTrends: DayOfWeekTrend[] = ([0, 1, 2, 3, 4, 5, 6] as const).map(
      (dow) => {
        const observed = dowCounts[dow];
        const total = dowTotals[dow];
        const avg = observed > 0 ? roundMetric(total / observed) : 0;
        const multiplier =
          avgDaily30d > 0 && observed > 0
            ? roundMetric(Math.min(2.2, Math.max(0.4, avg / avgDaily30d)))
            : 1.0;

        if (avg > peakAvg) {
          peakAvg = avg;
          peakDayOfWeek = dow;
        }

        return {
          dayOfWeek: dow,
          dayLabel: DAY_OF_WEEK_LABELS[dow],
          totalUnits: total,
          daysObserved: observed,
          avgUnits: avg,
          multiplier,
        };
      }
    );

    result.set(prod.id, {
      productId: prod.id,
      totalUnits7d,
      totalUnits14d,
      totalUnits30d,
      avgDaily7d,
      avgDaily14d,
      avgDaily30d,
      historySpanDays,
      activeSalesDays,
      dailySales14d,
      dayOfWeekTrends,
      peakDayOfWeek,
      earliestSaleDate: span?.earliest_date ?? null,
      latestSaleDate: span?.latest_date ?? null,
    });
  }

  return result;
}

export async function getProductSalesAnalytics(
  db: DatabaseExecutor,
  productId: string,
  referenceDate?: Date
): Promise<ProductSalesAnalytics | null> {
  const map = await aggregateSalesHistory(db, { productId, referenceDate });
  return map.get(productId) ?? null;
}

/**
 * Generates 21 days of realistic sari-sari store sales history locally for the
 * top 10 seeded items (leaving the remaining items sparse) so the owner can
 * test both LiteRT (14+ days history) and WMA fallback (<14 days) immediately
 * without internet.
 *
 * Strictly obeys the commutative delta rule: inserts matching historical
 * RESTOCK deltas before historical SALE deltas so every product maintains
 * zero ledger drift and realistic remaining stock levels.
 */
export async function seedDemoSalesHistory(
  db: TransactionalDatabase,
  referenceDate: Date = new Date()
): Promise<{ salesCreated: number; unitsSold: number }> {
  const existingSales = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM sales'
  );
  if ((existingSales?.count ?? 0) >= 15) {
    return { salesCreated: 0, unitsSold: 0 };
  }

  // Deterministic velocity profiles (units/day baseline) for 10 fast/medium movers
  // Products prod-011..prod-015 intentionally stay sparse to demonstrate WMA fallback
  const demoProfiles: readonly {
    productId: string;
    baseDaily: number;
    weekendBoost: number;
    targetEndingStock: number;
  }[] = [
    { productId: 'prod-001', baseDaily: 5, weekendBoost: 3, targetEndingStock: 6 },
    { productId: 'prod-002', baseDaily: 4, weekendBoost: 2, targetEndingStock: 8 },
    { productId: 'prod-003', baseDaily: 3, weekendBoost: 2, targetEndingStock: 4 },
    { productId: 'prod-004', baseDaily: 2, weekendBoost: 1, targetEndingStock: 5 },
    { productId: 'prod-005', baseDaily: 2, weekendBoost: 1, targetEndingStock: 7 },
    { productId: 'prod-006', baseDaily: 6, weekendBoost: 2, targetEndingStock: 9 },
    { productId: 'prod-007', baseDaily: 7, weekendBoost: 3, targetEndingStock: 10 },
    { productId: 'prod-008', baseDaily: 4, weekendBoost: 3, targetEndingStock: 5 },
    { productId: 'prod-009', baseDaily: 4, weekendBoost: 3, targetEndingStock: 6 },
    { productId: 'prod-010', baseDaily: 5, weekendBoost: 2, targetEndingStock: 11 },
  ];

  const refDayStart = parseUtcDateKey(toUtcDateKey(referenceDate));

  return runWriteTransaction(db, async (txn) => {
    const productsById = new Map<string, Product>();
    for (const profile of demoProfiles) {
      const prod = await txn.getFirstAsync<Product>(
        'SELECT * FROM products WHERE id = ?',
        profile.productId
      );
      if (prod) {
        productsById.set(prod.id, prod);
      }
    }

    if (productsById.size === 0) {
      return { salesCreated: 0, unitsSold: 0 };
    }

    // Pre-calculate total 21-day units per product so we apply exact historical RESTOCK deltas first
    const dailyPlan = new Map<number, { product: Product; qty: number }[]>();
    const totalNeededByProduct = new Map<string, number>();

    for (let dayOffset = -20; dayOffset <= 0; dayOffset += 1) {
      const dayDate = addDaysUtc(refDayStart, dayOffset);
      const dow = dayDate.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const isMidweekDip = dow === 2 || dow === 3;
      const lines: { product: Product; qty: number }[] = [];

      for (let idx = 0; idx < demoProfiles.length; idx += 1) {
        const profile = demoProfiles[idx];
        const prod = productsById.get(profile.productId);
        if (!prod) continue;

        const trendBump = dayOffset >= -6 ? 1 : 0;
        const ripple = (Math.abs(dayOffset) + idx) % 3 === 0 ? 1 : 0;
        const qty = Math.max(
          1,
          profile.baseDaily +
            (isWeekend ? profile.weekendBoost : isMidweekDip ? -1 : 0) +
            trendBump +
            ripple
        );

        lines.push({ product: prod, qty });
        totalNeededByProduct.set(
          prod.id,
          (totalNeededByProduct.get(prod.id) ?? 0) + qty
        );
      }

      dailyPlan.set(dayOffset, lines);
    }

    // Apply historical RESTOCK delta 22 days ago so ending stock lands on targetEndingStock
    const restockTimestamp = new Date(
      addDaysUtc(refDayStart, -22).getTime() + 8 * 3_600_000
    ).toISOString();

    for (const profile of demoProfiles) {
      const prod = productsById.get(profile.productId);
      if (!prod) continue;
      const totalSold = totalNeededByProduct.get(prod.id) ?? 0;
      const restockNeeded =
        totalSold + profile.targetEndingStock - prod.current_stock;
      if (restockNeeded > 0) {
        await applyStockDeltaInTransaction(txn, {
          productId: prod.id,
          deltaQuantity: restockNeeded,
          reason: 'RESTOCK',
          timestamp: restockTimestamp,
        });
      }
    }

    let salesCreated = 0;
    let unitsSold = 0;

    for (let dayOffset = -20; dayOffset <= 0; dayOffset += 1) {
      const lines = dailyPlan.get(dayOffset) ?? [];
      if (lines.length === 0) continue;

      const saleTimestamp = new Date(
        addDaysUtc(refDayStart, dayOffset).getTime() + 14 * 3_600_000
      ).toISOString();
      const saleId = generateId('sale_demo');

      const totalAmount = roundCurrency(
        lines.reduce((sum, l) => sum + l.product.unit_price * l.qty, 0)
      );

      await txn.runAsync(
        `INSERT INTO sales (
          id, total_amount, cash_received, change_amount, created_at
        ) VALUES (?, ?, ?, 0, ?)`,
        saleId,
        totalAmount,
        totalAmount,
        saleTimestamp
      );

      for (const line of lines) {
        const saleItemId = generateId('sitem_demo');
        await txn.runAsync(
          `INSERT INTO sale_items (
            id, sale_id, product_id, quantity, price_at_sale
          ) VALUES (?, ?, ?, ?, ?)`,
          saleItemId,
          saleId,
          line.product.id,
          line.qty,
          line.product.unit_price
        );

        await applyStockDeltaInTransaction(txn, {
          productId: line.product.id,
          deltaQuantity: -line.qty,
          reason: 'SALE',
          timestamp: saleTimestamp,
        });

        await enqueueOutboxMutation(txn, {
          entityTable: 'sale_items',
          entityId: saleItemId,
          action: 'INSERT',
          payload: {
            id: saleItemId,
            sale_id: saleId,
            product_id: line.product.id,
            quantity: line.qty,
            price_at_sale: line.product.unit_price,
          },
          queuedAt: saleTimestamp,
        });

        unitsSold += line.qty;
      }

      await enqueueOutboxMutation(txn, {
        entityTable: 'sales',
        entityId: saleId,
        action: 'INSERT',
        payload: {
          id: saleId,
          total_amount: totalAmount,
          cash_received: totalAmount,
          change_amount: 0,
          created_at: saleTimestamp,
          item_count: lines.length,
        },
        queuedAt: saleTimestamp,
      });

      salesCreated += 1;
    }

    return { salesCreated, unitsSold };
  });
}
