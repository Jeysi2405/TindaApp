import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type { Product, Sale, SaleItem, StockMovement } from '../types/models';

const SETTING_LAST_BACKUP_KEY = 'last_local_backup_v1';

export interface LocalBackupMetadata {
  format: 'SQLITE_DB' | 'CSV';
  fileName: string;
  locationLabel: string;
  bytesWritten: number;
  exportedAt: string;
}

export interface CsvSnapshotBundle {
  fileName: string;
  csvContent: string;
  productCount: number;
  saleCount: number;
  movementCount: number;
}

/**
 * RFC-4180 CSV field serializer with spreadsheet formula-injection protection
 * for free-text columns (prefixes leading =, +, -, @ in text cells with a quote).
 */
export function escapeCsvCell(
  value: string | number | null | undefined,
  options?: { isNumeric?: boolean }
): string {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);
  if (!options?.isNumeric && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsvRow(
  cells: readonly { value: string | number | null | undefined; numeric?: boolean }[]
): string {
  return cells
    .map((c) => escapeCsvCell(c.value, { isNumeric: c.numeric }))
    .join(',');
}

/**
 * Builds a complete, human-readable UTF-8 CSV backup directly from local SQLite
 * containing Products Inventory, Sales Receipts, Sale Line Items, and the
 * Stock Movements delta ledger. 100% offline.
 */
export async function generateStoreCsvSnapshot(
  db: DatabaseExecutor,
  now: Date = new Date()
): Promise<CsvSnapshotBundle> {
  const [products, sales, saleItems, movements] = await Promise.all([
    db.getAllAsync<Product>(
      'SELECT * FROM products ORDER BY category ASC, name ASC'
    ),
    db.getAllAsync<Sale>('SELECT * FROM sales ORDER BY created_at DESC'),
    db.getAllAsync<SaleItem>('SELECT * FROM sale_items ORDER BY rowid ASC'),
    db.getAllAsync<StockMovement>(
      'SELECT * FROM stock_movements ORDER BY created_at DESC, rowid DESC'
    ),
  ]);

  const lines: string[] = [];

  lines.push('# TindaApp Offline Backup (CSV)');
  lines.push(`# Exported At,${escapeCsvCell(now.toISOString())}`);
  lines.push('');

  lines.push('[PRODUCTS]');
  lines.push(
    'id,name,barcode,category,unit_price,cost_price,current_stock,low_stock_threshold,updated_at'
  );
  for (const p of products) {
    lines.push(
      buildCsvRow([
        { value: p.id },
        { value: p.name },
        { value: p.barcode },
        { value: p.category },
        { value: p.unit_price, numeric: true },
        { value: p.cost_price, numeric: true },
        { value: p.current_stock, numeric: true },
        { value: p.low_stock_threshold, numeric: true },
        { value: p.updated_at },
      ])
    );
  }

  lines.push('');
  lines.push('[SALES]');
  lines.push('id,total_amount,cash_received,change_amount,created_at');
  for (const s of sales) {
    lines.push(
      buildCsvRow([
        { value: s.id },
        { value: s.total_amount, numeric: true },
        { value: s.cash_received, numeric: true },
        { value: s.change_amount, numeric: true },
        { value: s.created_at },
      ])
    );
  }

  lines.push('');
  lines.push('[SALE_ITEMS]');
  lines.push('id,sale_id,product_id,quantity,price_at_sale');
  for (const si of saleItems) {
    lines.push(
      buildCsvRow([
        { value: si.id },
        { value: si.sale_id },
        { value: si.product_id },
        { value: si.quantity, numeric: true },
        { value: si.price_at_sale, numeric: true },
      ])
    );
  }

  lines.push('');
  lines.push('[STOCK_MOVEMENTS]');
  lines.push('id,product_id,delta_quantity,reason,created_at');
  for (const m of movements) {
    lines.push(
      buildCsvRow([
        { value: m.id },
        { value: m.product_id },
        { value: m.delta_quantity, numeric: true },
        { value: m.reason },
        { value: m.created_at },
      ])
    );
  }

  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '_')
    .slice(0, 15);

  return {
    fileName: `tindaapp_export_${stamp}.csv`,
    csvContent: lines.join('\r\n') + '\r\n',
    productCount: products.length,
    saleCount: sales.length,
    movementCount: movements.length,
  };
}

interface SettingRow {
  value: string;
}

export async function getLastBackupMetadata(
  db: DatabaseExecutor
): Promise<LocalBackupMetadata | null> {
  const row = await db.getFirstAsync<SettingRow>(
    'SELECT value FROM app_settings WHERE key = ?',
    SETTING_LAST_BACKUP_KEY
  );
  if (!row) return null;
  try {
    return JSON.parse(row.value) as LocalBackupMetadata;
  } catch {
    return null;
  }
}

export async function recordLastBackupMetadata(
  db: TransactionalDatabase,
  metadata: LocalBackupMetadata
): Promise<void> {
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      SETTING_LAST_BACKUP_KEY,
      JSON.stringify(metadata),
      metadata.exportedAt
    );
  });
}
