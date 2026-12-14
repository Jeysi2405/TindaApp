import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';
import type {
  Product,
  StockIntegrityRow,
  StockMovement,
  StockMovementReason,
  StockMovementWithProduct,
} from '../types/models';
import { generateId, roundCurrency } from './id';
import { enqueueOutboxMutation } from './outboxService';

export class ProductNotFoundError extends Error {
  readonly productId: string;

  constructor(productId: string) {
    super(`Product not found: ${productId}`);
    this.name = 'ProductNotFoundError';
    this.productId = productId;
  }
}

export class InsufficientStockError extends Error {
  readonly productId: string;
  readonly productName: string;
  readonly available: number;
  readonly requestedDelta: number;

  constructor(
    productId: string,
    productName: string,
    available: number,
    requestedDelta: number
  ) {
    super(
      `Insufficient stock for "${productName}" (available: ${available}, requested change: ${requestedDelta})`
    );
    this.name = 'InsufficientStockError';
    this.productId = productId;
    this.productName = productName;
    this.available = available;
    this.requestedDelta = requestedDelta;
  }
}

export interface ProductQueryFilter {
  search?: string;
  category?: string;
  lowStockOnly?: boolean;
}

export interface CreateProductInput {
  name: string;
  barcode?: string | null;
  category: string;
  unitPrice: number;
  costPrice: number;
  initialStock?: number;
  lowStockThreshold?: number;
}

export interface UpdateProductMetadataInput {
  name?: string;
  barcode?: string | null;
  category?: string;
  unitPrice?: number;
  costPrice?: number;
  lowStockThreshold?: number;
}

export interface ApplyStockDeltaInput {
  productId: string;
  deltaQuantity: number;
  reason: StockMovementReason;
  allowNegativeStock?: boolean;
  timestamp?: string;
}

export interface ApplyStockDeltaResult {
  movement: StockMovement;
  updatedStock: number;
}

export interface DeleteProductResult {
  productId: string;
  archived: boolean;
}

const ARCHIVED_PRODUCTS_SETTINGS_KEY = 'archived_product_ids_v1';

async function getArchivedProductIds(db: DatabaseExecutor): Promise<string[]> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    ARCHIVED_PRODUCTS_SETTINGS_KEY
  );
  if (!row?.value) {
    return [];
  }
  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

/**
 * Core commutative inventory mutation primitive.
 *
 * CRITICAL DATA RULE:
 * Never overwrites `products.current_stock` with an absolute number.
 * Always applies a relative SQL delta (`current_stock = current_stock + ?`)
 * paired with an immutable `stock_movements` ledger row and a `STOCK_DELTA`
 * outbox mutation inside the caller's SQLite transaction.
 */
export async function applyStockDeltaInTransaction(
  txn: DatabaseExecutor,
  input: ApplyStockDeltaInput
): Promise<ApplyStockDeltaResult> {
  const {
    productId,
    deltaQuantity,
    reason,
    allowNegativeStock = false,
    timestamp = new Date().toISOString(),
  } = input;

  if (!Number.isInteger(deltaQuantity) || deltaQuantity === 0) {
    throw new Error(
      `Stock delta must be a non-zero integer, received: ${deltaQuantity}`
    );
  }

  if (reason === 'SALE' && deltaQuantity > 0) {
    throw new Error('SALE stock movements must have a negative deltaQuantity');
  }
  if (reason === 'RESTOCK' && deltaQuantity < 0) {
    throw new Error(
      'RESTOCK stock movements must have a positive deltaQuantity'
    );
  }

  const updateResult =
    !allowNegativeStock && deltaQuantity < 0
      ? await txn.runAsync(
          `UPDATE products
           SET current_stock = current_stock + ?, updated_at = ?
           WHERE id = ? AND current_stock + ? >= 0`,
          deltaQuantity,
          timestamp,
          productId,
          deltaQuantity
        )
      : await txn.runAsync(
          `UPDATE products
           SET current_stock = current_stock + ?, updated_at = ?
           WHERE id = ?`,
          deltaQuantity,
          timestamp,
          productId
        );

  if (updateResult.changes === 0) {
    const existing = await txn.getFirstAsync<
      Pick<Product, 'id' | 'name' | 'current_stock'>
    >('SELECT id, name, current_stock FROM products WHERE id = ?', productId);

    if (!existing) {
      throw new ProductNotFoundError(productId);
    }

    throw new InsufficientStockError(
      existing.id,
      existing.name,
      existing.current_stock,
      deltaQuantity
    );
  }

  const movement: StockMovement = {
    id: generateId('mov'),
    product_id: productId,
    delta_quantity: deltaQuantity,
    reason,
    created_at: timestamp,
  };

  await txn.runAsync(
    `INSERT INTO stock_movements (
      id, product_id, delta_quantity, reason, created_at
    ) VALUES (?, ?, ?, ?, ?)`,
    movement.id,
    movement.product_id,
    movement.delta_quantity,
    movement.reason,
    movement.created_at
  );

  await enqueueOutboxMutation(txn, {
    entityTable: 'stock_movements',
    entityId: movement.id,
    action: 'STOCK_DELTA',
    payload: {
      id: movement.id,
      product_id: movement.product_id,
      delta_quantity: movement.delta_quantity,
      reason: movement.reason,
      created_at: movement.created_at,
    },
    queuedAt: timestamp,
  });

  const updated = await txn.getFirstAsync<{ current_stock: number }>(
    'SELECT current_stock FROM products WHERE id = ?',
    productId
  );

  return {
    movement,
    updatedStock: updated?.current_stock ?? 0,
  };
}

/**
 * Applies a standalone commutative stock delta inside an atomic SQLite transaction.
 */
export async function applyStockDelta(
  db: TransactionalDatabase,
  input: ApplyStockDeltaInput
): Promise<ApplyStockDeltaResult> {
  return runWriteTransaction(db, (txn) =>
    applyStockDeltaInTransaction(txn, input)
  );
}

export async function restockProduct(
  db: TransactionalDatabase,
  productId: string,
  quantity: number
): Promise<ApplyStockDeltaResult> {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Restock quantity must be a positive whole number');
  }
  return applyStockDelta(db, {
    productId,
    deltaQuantity: quantity,
    reason: 'RESTOCK',
  });
}

export async function adjustProductStock(
  db: TransactionalDatabase,
  productId: string,
  deltaQuantity: number,
  allowNegativeStock = false
): Promise<ApplyStockDeltaResult> {
  return applyStockDelta(db, {
    productId,
    deltaQuantity,
    reason: 'ADJUSTMENT',
    allowNegativeStock,
  });
}

export async function createProduct(
  db: TransactionalDatabase,
  input: CreateProductInput
): Promise<Product> {
  const name = input.name.trim();
  const category = input.category.trim() || 'General';
  const barcode = input.barcode?.trim() ? input.barcode.trim() : null;
  const unitPrice = roundCurrency(input.unitPrice);
  const costPrice = roundCurrency(input.costPrice);
  const initialStock = input.initialStock ?? 0;
  const lowStockThreshold = input.lowStockThreshold ?? 5;

  if (!name) {
    throw new Error('Product name is required');
  }
  if (unitPrice < 0 || costPrice < 0) {
    throw new Error('Unit price and cost price must be non-negative');
  }
  if (!Number.isInteger(initialStock) || initialStock < 0) {
    throw new Error('Initial stock must be a non-negative integer');
  }
  if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
    throw new Error('Low stock threshold must be a non-negative integer');
  }

  return runWriteTransaction(db, async (txn) => {
    const id = generateId('prod');
    const now = new Date().toISOString();

    await txn.runAsync(
      `INSERT INTO products (
        id, name, barcode, category, unit_price, cost_price,
        current_stock, low_stock_threshold, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      id,
      name,
      barcode,
      category,
      unitPrice,
      costPrice,
      lowStockThreshold,
      now
    );

    await enqueueOutboxMutation(txn, {
      entityTable: 'products',
      entityId: id,
      action: 'INSERT',
      payload: {
        id,
        name,
        barcode,
        category,
        unit_price: unitPrice,
        cost_price: costPrice,
        low_stock_threshold: lowStockThreshold,
        updated_at: now,
      },
      queuedAt: now,
    });

    if (initialStock > 0) {
      await applyStockDeltaInTransaction(txn, {
        productId: id,
        deltaQuantity: initialStock,
        reason: 'RESTOCK',
        timestamp: now,
      });
    }

    const created = await txn.getFirstAsync<Product>(
      'SELECT * FROM products WHERE id = ?',
      id
    );
    if (!created) {
      throw new Error('Failed to load newly created product');
    }
    return created;
  });
}

/**
 * Updates non-stock product attributes (name, barcode, prices, category, threshold).
 * Intentionally excludes `current_stock` so stock changes can only happen via
 * commutative delta operations.
 */
export async function updateProductMetadata(
  db: TransactionalDatabase,
  productId: string,
  patch: UpdateProductMetadataInput
): Promise<Product> {
  return runWriteTransaction(db, async (txn) => {
    const existing = await txn.getFirstAsync<Product>(
      'SELECT * FROM products WHERE id = ?',
      productId
    );
    if (!existing) {
      throw new ProductNotFoundError(productId);
    }

    const nextName =
      patch.name !== undefined ? patch.name.trim() : existing.name;
    const nextBarcode =
      patch.barcode !== undefined
        ? patch.barcode?.trim() || null
        : existing.barcode;
    const nextCategory =
      patch.category !== undefined ? patch.category.trim() : existing.category;
    const nextUnitPrice =
      patch.unitPrice !== undefined
        ? roundCurrency(patch.unitPrice)
        : existing.unit_price;
    const nextCostPrice =
      patch.costPrice !== undefined
        ? roundCurrency(patch.costPrice)
        : existing.cost_price;
    const nextThreshold =
      patch.lowStockThreshold !== undefined
        ? patch.lowStockThreshold
        : existing.low_stock_threshold;

    if (!nextName) {
      throw new Error('Product name cannot be empty');
    }
    if (nextUnitPrice < 0 || nextCostPrice < 0) {
      throw new Error('Prices must be non-negative');
    }
    if (!Number.isInteger(nextThreshold) || nextThreshold < 0) {
      throw new Error('Low stock threshold must be a non-negative integer');
    }

    const now = new Date().toISOString();

    await txn.runAsync(
      `UPDATE products
       SET name = ?, barcode = ?, category = ?, unit_price = ?, cost_price = ?,
           low_stock_threshold = ?, updated_at = ?
       WHERE id = ?`,
      nextName,
      nextBarcode,
      nextCategory,
      nextUnitPrice,
      nextCostPrice,
      nextThreshold,
      now,
      productId
    );

    await enqueueOutboxMutation(txn, {
      entityTable: 'products',
      entityId: productId,
      action: 'UPDATE',
      payload: {
        id: productId,
        name: nextName,
        barcode: nextBarcode,
        category: nextCategory,
        unit_price: nextUnitPrice,
        cost_price: nextCostPrice,
        low_stock_threshold: nextThreshold,
        updated_at: now,
      },
      queuedAt: now,
    });

    const updated = await txn.getFirstAsync<Product>(
      'SELECT * FROM products WHERE id = ?',
      productId
    );
    if (!updated) {
      throw new ProductNotFoundError(productId);
    }
    return updated;
  });
}

/**
 * Removes a product from active POS/Stock/Restock views without breaking
 * historical sales or commutative stock_movements foreign keys:
 * - If the product has no sale_items or stock_movements rows, deletes it directly.
 * - Otherwise, archives its ID in `app_settings`, clears its barcode for reuse,
 *   and removes any cached `demand_forecasts` entry while keeping historical
 *   `sale_items` and `stock_movements` 100% intact.
 */
export async function deleteProduct(
  db: TransactionalDatabase,
  productId: string
): Promise<DeleteProductResult> {
  return runWriteTransaction(db, async (txn) => {
    const existing = await txn.getFirstAsync<Product>(
      'SELECT * FROM products WHERE id = ?',
      productId
    );
    if (!existing) {
      throw new ProductNotFoundError(productId);
    }

    const now = new Date().toISOString();
    const [saleRef, movementRef] = await Promise.all([
      txn.getFirstAsync<{ one: number }>(
        'SELECT 1 AS one FROM sale_items WHERE product_id = ? LIMIT 1',
        productId
      ),
      txn.getFirstAsync<{ one: number }>(
        'SELECT 1 AS one FROM stock_movements WHERE product_id = ? LIMIT 1',
        productId
      ),
    ]);

    const hasHistory = Boolean(saleRef || movementRef);

    if (!hasHistory) {
      await txn.runAsync('DELETE FROM products WHERE id = ?', productId);
      await enqueueOutboxMutation(txn, {
        entityTable: 'products',
        entityId: productId,
        action: 'DELETE',
        payload: {
          id: productId,
          archived: false,
          updated_at: now,
        },
        queuedAt: now,
      });
      return { productId, archived: false };
    }

    const archivedIds = await getArchivedProductIds(txn);
    if (!archivedIds.includes(productId)) {
      archivedIds.push(productId);
      await txn.runAsync(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`,
        ARCHIVED_PRODUCTS_SETTINGS_KEY,
        JSON.stringify(archivedIds),
        now
      );
    }

    // Free unique barcode for potential reuse while preserving historical name/cost joins
    await txn.runAsync(
      'UPDATE products SET barcode = NULL, updated_at = ? WHERE id = ?',
      now,
      productId
    );

    // Clear cached forecast row so archived item drops out of Restock immediately
    await txn.runAsync(
      'DELETE FROM demand_forecasts WHERE product_id = ?',
      productId
    );

    await enqueueOutboxMutation(txn, {
      entityTable: 'products',
      entityId: productId,
      action: 'DELETE',
      payload: {
        id: productId,
        archived: true,
        updated_at: now,
      },
      queuedAt: now,
    });

    return { productId, archived: true };
  });
}

/**
 * Permanently wipes all store catalog, sales, stock movement history, forecasts,
 * outbox rows, and archived product IDs while respecting SQLite foreign keys
 * (`PRAGMA foreign_keys = ON`) and keeping user preferences (Theme, Owner PIN,
 * and tutorial completion state) intact.
 */
export async function clearAllStoreData(
  db: TransactionalDatabase
): Promise<void> {
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync('DELETE FROM sale_items');
    await txn.runAsync('DELETE FROM sales');
    await txn.runAsync('DELETE FROM stock_movements');
    await txn.runAsync('DELETE FROM demand_forecasts');
    await txn.runAsync('DELETE FROM products');
    await txn.runAsync('DELETE FROM outbox_mutations');
    await txn.runAsync(
      'DELETE FROM app_settings WHERE key = ?',
      ARCHIVED_PRODUCTS_SETTINGS_KEY
    );
  });
}

export async function listProducts(
  db: DatabaseExecutor,
  filter?: ProductQueryFilter
): Promise<Product[]> {
  const archivedIds = await getArchivedProductIds(db);
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (archivedIds.length > 0) {
    const placeholders = archivedIds.map(() => '?').join(', ');
    conditions.push(`id NOT IN (${placeholders})`);
    params.push(...archivedIds);
  }

  if (filter?.category && filter.category !== 'All') {
    conditions.push('category = ?');
    params.push(filter.category);
  }

  if (filter?.lowStockOnly) {
    conditions.push('current_stock <= low_stock_threshold');
  }

  if (filter?.search && filter.search.trim().length > 0) {
    const pattern = `%${filter.search.trim()}%`;
    conditions.push('(name LIKE ? OR barcode LIKE ? OR category LIKE ?)');
    params.push(pattern, pattern, pattern);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return db.getAllAsync<Product>(
    `SELECT * FROM products ${whereClause} ORDER BY category ASC, name ASC`,
    ...params
  );
}

export async function getProductById(
  db: DatabaseExecutor,
  productId: string
): Promise<Product | null> {
  return db.getFirstAsync<Product>(
    'SELECT * FROM products WHERE id = ?',
    productId
  );
}

export async function getProductByBarcode(
  db: DatabaseExecutor,
  barcode: string
): Promise<Product | null> {
  const archivedIds = await getArchivedProductIds(db);
  if (archivedIds.length > 0) {
    const placeholders = archivedIds.map(() => '?').join(', ');
    return db.getFirstAsync<Product>(
      `SELECT * FROM products WHERE barcode = ? AND id NOT IN (${placeholders})`,
      barcode.trim(),
      ...archivedIds
    );
  }
  return db.getFirstAsync<Product>(
    'SELECT * FROM products WHERE barcode = ?',
    barcode.trim()
  );
}

export async function listCategories(db: DatabaseExecutor): Promise<string[]> {
  const archivedIds = await getArchivedProductIds(db);
  const rows =
    archivedIds.length > 0
      ? await db.getAllAsync<{ category: string }>(
          `SELECT DISTINCT category FROM products WHERE id NOT IN (${archivedIds.map(() => '?').join(', ')}) ORDER BY category ASC`,
          ...archivedIds
        )
      : await db.getAllAsync<{ category: string }>(
          'SELECT DISTINCT category FROM products ORDER BY category ASC'
        );
  return rows.map((r) => r.category);
}

export async function listStockMovements(
  db: DatabaseExecutor,
  limit = 60
): Promise<StockMovementWithProduct[]> {
  return db.getAllAsync<StockMovementWithProduct>(
    `SELECT
       m.id,
       m.product_id,
       m.delta_quantity,
       m.reason,
       m.created_at,
       p.name AS product_name,
       p.current_stock AS current_stock
     FROM stock_movements m
     INNER JOIN products p ON p.id = m.product_id
     ORDER BY m.created_at DESC, m.rowid DESC
     LIMIT ?`,
    limit
  );
}

/**
 * Audits every product's cached `current_stock` against the sum of its
 * immutable `stock_movements` ledger entries. Any row with `drift !== 0`
 * indicates ledger divergence (should always be empty under commutative deltas).
 */
export async function verifyStockIntegrity(
  db: DatabaseExecutor
): Promise<StockIntegrityRow[]> {
  return db.getAllAsync<StockIntegrityRow>(
    `SELECT
       p.id AS product_id,
       p.name AS product_name,
       p.current_stock AS current_stock,
       COALESCE(SUM(m.delta_quantity), 0) AS ledger_sum,
       p.current_stock - COALESCE(SUM(m.delta_quantity), 0) AS drift
     FROM products p
     LEFT JOIN stock_movements m ON m.product_id = p.id
     GROUP BY p.id
     ORDER BY p.name ASC`
  );
}
