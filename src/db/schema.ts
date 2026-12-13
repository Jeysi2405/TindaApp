/**
 * SQLite PRAGMAs tuned for an offline-first single-device POS:
 * - WAL mode: fast non-blocking reads alongside atomic writes
 * - foreign_keys = ON: enforce relational integrity across sales/items/movements
 * - synchronous = FULL: protects committed transactions against sudden power loss
 * - busy_timeout = 5000: prevents spurious SQLITE_BUSY errors under rapid taps
 */
export const DATABASE_PRAGMAS_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;
`;

export const SCHEMA_VERSION = 2;

/**
 * Normalized relational schema (Version 1) for TindaApp.
 * Inventory counts are mutated exclusively via commutative delta operations
 * (UPDATE products SET current_stock = current_stock + ?) paired with an
 * immutable stock_movements ledger row inside a single SQLite transaction.
 */
export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  barcode TEXT UNIQUE,
  category TEXT NOT NULL,
  unit_price REAL NOT NULL CHECK (unit_price >= 0),
  cost_price REAL NOT NULL CHECK (cost_price >= 0),
  current_stock INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY NOT NULL,
  total_amount REAL NOT NULL CHECK (total_amount >= 0),
  cash_received REAL NOT NULL CHECK (cash_received >= 0),
  change_amount REAL NOT NULL CHECK (change_amount >= 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY NOT NULL,
  sale_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  price_at_sale REAL NOT NULL CHECK (price_at_sale >= 0),
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL,
  delta_quantity INTEGER NOT NULL CHECK (delta_quantity != 0),
  reason TEXT NOT NULL CHECK (reason IN ('SALE', 'RESTOCK', 'ADJUSTMENT')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS outbox_mutations (
  id TEXT PRIMARY KEY NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  payload TEXT NOT NULL,
  queued_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_category
  ON products (category);

CREATE INDEX IF NOT EXISTS idx_products_name
  ON products (name);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id
  ON sale_items (sale_id);

CREATE INDEX IF NOT EXISTS idx_sale_items_product_id
  ON sale_items (product_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created
  ON stock_movements (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outbox_mutations_queued_at
  ON outbox_mutations (queued_at ASC);
`;

/**
 * Schema Version 2: Adds local on-device forecast cache (populated by LiteRT
 * foreground/WorkManager background refreshes) and local app settings storage.
 */
export const SCHEMA_V2_SQL = `
CREATE TABLE IF NOT EXISTS demand_forecasts (
  product_id TEXT PRIMARY KEY NOT NULL,
  predicted_7d_demand REAL NOT NULL CHECK (predicted_7d_demand >= 0),
  recommended_restock_qty INTEGER NOT NULL CHECK (recommended_restock_qty >= 0),
  estimated_restock_cost REAL NOT NULL CHECK (estimated_restock_cost >= 0),
  model_source TEXT NOT NULL CHECK (model_source IN ('LITERT', 'WMA_FALLBACK')),
  history_days INTEGER NOT NULL DEFAULT 0 CHECK (history_days >= 0),
  avg_daily_7d REAL NOT NULL DEFAULT 0,
  avg_daily_14d REAL NOT NULL DEFAULT 0,
  avg_daily_30d REAL NOT NULL DEFAULT 0,
  peak_day_of_week INTEGER CHECK (peak_day_of_week IS NULL OR (peak_day_of_week >= 0 AND peak_day_of_week <= 6)),
  computed_at TEXT NOT NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_created_at
  ON sales (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_reason_created
  ON stock_movements (reason, created_at DESC);
`;
