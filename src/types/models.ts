export type StockMovementReason = 'SALE' | 'RESTOCK' | 'ADJUSTMENT';

export type OutboxEntityTable =
  | 'products'
  | 'sales'
  | 'sale_items'
  | 'stock_movements';

export type OutboxAction = 'INSERT' | 'UPDATE' | 'DELETE' | 'STOCK_DELTA';

export interface Product {
  id: string;
  name: string;
  barcode: string | null;
  category: string;
  unit_price: number;
  cost_price: number;
  current_stock: number;
  low_stock_threshold: number;
  updated_at: string;
}

export interface Sale {
  id: string;
  total_amount: number;
  cash_received: number;
  change_amount: number;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  quantity: number;
  price_at_sale: number;
}

export interface SaleItemWithProduct extends SaleItem {
  product_name: string;
}

export interface SaleWithItems extends Sale {
  items: SaleItemWithProduct[];
}

export interface StockMovement {
  id: string;
  product_id: string;
  delta_quantity: number;
  reason: StockMovementReason;
  created_at: string;
}

export interface StockMovementWithProduct extends StockMovement {
  product_name: string;
  current_stock: number;
}

export interface OutboxMutation {
  id: string;
  entity_table: OutboxEntityTable;
  entity_id: string;
  action: OutboxAction;
  payload: string;
  queued_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface StockIntegrityRow {
  product_id: string;
  product_name: string;
  current_stock: number;
  ledger_sum: number;
  drift: number;
}

export type DayOfWeekIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DailySalesPoint {
  date: string;
  dayOfWeek: DayOfWeekIndex;
  unitsSold: number;
}

export interface DayOfWeekTrend {
  dayOfWeek: DayOfWeekIndex;
  dayLabel: string;
  totalUnits: number;
  daysObserved: number;
  avgUnits: number;
  multiplier: number;
}

export interface ProductSalesAnalytics {
  productId: string;
  totalUnits7d: number;
  totalUnits14d: number;
  totalUnits30d: number;
  avgDaily7d: number;
  avgDaily14d: number;
  avgDaily30d: number;
  historySpanDays: number;
  activeSalesDays: number;
  dailySales14d: number[];
  dayOfWeekTrends: DayOfWeekTrend[];
  peakDayOfWeek: DayOfWeekIndex | null;
  earliestSaleDate: string | null;
  latestSaleDate: string | null;
}

export type ForecastModelSource = 'LITERT' | 'WMA_FALLBACK';

export type RestockUrgency = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'OK';

export interface DemandForecastRecord {
  product_id: string;
  predicted_7d_demand: number;
  recommended_restock_qty: number;
  estimated_restock_cost: number;
  model_source: ForecastModelSource;
  history_days: number;
  avg_daily_7d: number;
  avg_daily_14d: number;
  avg_daily_30d: number;
  peak_day_of_week: DayOfWeekIndex | null;
  computed_at: string;
}

export interface RestockSuggestion extends DemandForecastRecord {
  product_name: string;
  category: string;
  barcode: string | null;
  current_stock: number;
  low_stock_threshold: number;
  unit_price: number;
  cost_price: number;
  days_of_stock_left: number | null;
  urgency: RestockUrgency;
}

export interface UpdateCheckResult {
  status: 'UP_TO_DATE' | 'UPDATE_AVAILABLE' | 'OFFLINE_OR_UNREACHABLE';
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  checkedAt: string;
  message: string;
  releaseTitle?: string | null;
  releaseNotes?: string | null;
  releaseUrl?: string | null;
  apkDownloadUrl?: string | null;
  apkFileName?: string | null;
  apkSizeBytes?: number | null;
}

