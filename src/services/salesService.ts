import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type {
  Product,
  Sale,
  SaleItem,
  SaleItemWithProduct,
  SaleWithItems,
} from '../types/models';
import { generateId, roundCurrency } from './id';
import {
  applyStockDeltaInTransaction,
  ProductNotFoundError,
} from './inventoryService';
import { enqueueOutboxMutation } from './outboxService';

export interface SaleLineInput {
  productId: string;
  quantity: number;
}

export interface RecordSaleInput {
  items: readonly SaleLineInput[];
  cashReceived: number;
  allowNegativeStock?: boolean;
}

export interface RecordSaleResult {
  sale: Sale;
  items: SaleItem[];
}

export interface DailySalesSummary {
  salesCount: number;
  totalRevenue: number;
  estimatedProfit: number;
  totalUnitsSold: number;
}

/**
 * Commits a complete POS sale atomically inside a single SQLite transaction:
 * 1. Consolidates duplicate product lines and validates quantities
 * 2. Loads authoritative local unit_price from `products`
 * 3. Validates cashReceived >= totalAmount and computes exact change
 * 4. Inserts `sales` header + `sale_items` rows
 * 5. Applies commutative `-quantity` deltas to `products.current_stock`
 *    and inserts `'SALE'` rows into `stock_movements`
 * 6. Enqueues `outbox_mutations` for future cloud sync
 *
 * If any step fails (e.g., insufficient stock on the 3rd item), SQLite rolls
 * back every insert and stock delta atomically.
 */
export async function recordSale(
  db: TransactionalDatabase,
  input: RecordSaleInput
): Promise<RecordSaleResult> {
  if (!input.items || input.items.length === 0) {
    throw new Error('Cannot complete a sale with an empty cart');
  }

  // Merge duplicate productIds in the cart so each product gets a single clean line
  const merged = new Map<string, number>();
  for (const line of input.items) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(
        `Invalid quantity (${line.quantity}) for product ${line.productId}`
      );
    }
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
  }

  const cashReceived = roundCurrency(input.cashReceived);
  if (!Number.isFinite(cashReceived) || cashReceived < 0) {
    throw new Error('Cash received must be a valid non-negative amount');
  }

  return runWriteTransaction(db, async (txn) => {
    const now = new Date().toISOString();
    const saleId = generateId('sale');

    const resolvedLines: {
      product: Product;
      quantity: number;
      lineTotal: number;
    }[] = [];

    let totalAmount = 0;

    for (const [productId, quantity] of merged.entries()) {
      const product = await txn.getFirstAsync<Product>(
        'SELECT * FROM products WHERE id = ?',
        productId
      );
      if (!product) {
        throw new ProductNotFoundError(productId);
      }

      const lineTotal = roundCurrency(product.unit_price * quantity);
      totalAmount = roundCurrency(totalAmount + lineTotal);
      resolvedLines.push({ product, quantity, lineTotal });
    }

    if (cashReceived + 0.0001 < totalAmount) {
      throw new Error(
        `Insufficient cash received (received: ${cashReceived.toFixed(2)}, total: ${totalAmount.toFixed(2)})`
      );
    }

    const changeAmount = roundCurrency(Math.max(0, cashReceived - totalAmount));

    const sale: Sale = {
      id: saleId,
      total_amount: totalAmount,
      cash_received: cashReceived,
      change_amount: changeAmount,
      created_at: now,
    };

    await txn.runAsync(
      `INSERT INTO sales (
        id, total_amount, cash_received, change_amount, created_at
      ) VALUES (?, ?, ?, ?, ?)`,
      sale.id,
      sale.total_amount,
      sale.cash_received,
      sale.change_amount,
      sale.created_at
    );

    const committedItems: SaleItem[] = [];

    for (const line of resolvedLines) {
      const saleItem: SaleItem = {
        id: generateId('sitem'),
        sale_id: sale.id,
        product_id: line.product.id,
        quantity: line.quantity,
        price_at_sale: line.product.unit_price,
      };

      await txn.runAsync(
        `INSERT INTO sale_items (
          id, sale_id, product_id, quantity, price_at_sale
        ) VALUES (?, ?, ?, ?, ?)`,
        saleItem.id,
        saleItem.sale_id,
        saleItem.product_id,
        saleItem.quantity,
        saleItem.price_at_sale
      );

      // Apply commutative negative stock delta (-quantity) inside the same transaction
      await applyStockDeltaInTransaction(txn, {
        productId: line.product.id,
        deltaQuantity: -line.quantity,
        reason: 'SALE',
        allowNegativeStock: input.allowNegativeStock ?? false,
        timestamp: now,
      });

      await enqueueOutboxMutation(txn, {
        entityTable: 'sale_items',
        entityId: saleItem.id,
        action: 'INSERT',
        payload: { ...saleItem },
        queuedAt: now,
      });

      committedItems.push(saleItem);
    }

    await enqueueOutboxMutation(txn, {
      entityTable: 'sales',
      entityId: sale.id,
      action: 'INSERT',
      payload: {
        ...sale,
        item_count: committedItems.length,
      },
      queuedAt: now,
    });

    return {
      sale,
      items: committedItems,
    };
  });
}

export async function listRecentSales(
  db: DatabaseExecutor,
  limit = 30
): Promise<SaleWithItems[]> {
  const sales = await db.getAllAsync<Sale>(
    `SELECT id, total_amount, cash_received, change_amount, created_at
     FROM sales
     ORDER BY created_at DESC, rowid DESC
     LIMIT ?`,
    limit
  );

  if (sales.length === 0) {
    return [];
  }

  const placeholders = sales.map(() => '?').join(', ');
  const saleIds = sales.map((s) => s.id);

  const itemRows = await db.getAllAsync<SaleItemWithProduct>(
    `SELECT
       si.id,
       si.sale_id,
       si.product_id,
       si.quantity,
       si.price_at_sale,
       p.name AS product_name
     FROM sale_items si
     INNER JOIN products p ON p.id = si.product_id
     WHERE si.sale_id IN (${placeholders})
     ORDER BY si.rowid ASC`,
    ...saleIds
  );

  const itemsBySaleId = new Map<string, SaleItemWithProduct[]>();
  for (const row of itemRows) {
    const existing = itemsBySaleId.get(row.sale_id) ?? [];
    existing.push(row);
    itemsBySaleId.set(row.sale_id, existing);
  }

  return sales.map((sale) => ({
    ...sale,
    items: itemsBySaleId.get(sale.id) ?? [],
  }));
}

interface SummaryRow {
  sales_count: number;
  total_revenue: number;
}

interface ProfitRow {
  estimated_profit: number;
  total_units_sold: number;
}

/**
 * Returns local-day sales metrics computed directly from embedded SQLite.
 */
export async function getTodaySalesSummary(
  db: DatabaseExecutor
): Promise<DailySalesSummary> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  const salesSummary = await db.getFirstAsync<SummaryRow>(
    `SELECT
       COUNT(*) AS sales_count,
       COALESCE(SUM(total_amount), 0) AS total_revenue
     FROM sales
     WHERE created_at >= ?`,
    startIso
  );

  const profitSummary = await db.getFirstAsync<ProfitRow>(
    `SELECT
       COALESCE(SUM((si.price_at_sale - p.cost_price) * si.quantity), 0) AS estimated_profit,
       COALESCE(SUM(si.quantity), 0) AS total_units_sold
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     INNER JOIN products p ON p.id = si.product_id
     WHERE s.created_at >= ?`,
    startIso
  );

  return {
    salesCount: salesSummary?.sales_count ?? 0,
    totalRevenue: roundCurrency(salesSummary?.total_revenue ?? 0),
    estimatedProfit: roundCurrency(profitSummary?.estimated_profit ?? 0),
    totalUnitsSold: profitSummary?.total_units_sold ?? 0,
  };
}
