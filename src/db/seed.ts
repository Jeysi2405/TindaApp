import { runWriteTransaction, type TransactionalDatabase } from './client';

export interface SeedProductInput {
  id: string;
  name: string;
  barcode: string;
  category: string;
  unit_price: number;
  cost_price: number;
  initial_stock: number;
  low_stock_threshold: number;
}

/**
 * 15 everyday Philippine sari-sari store products ready for immediate offline testing.
 * Prices are in Philippine Pesos (PHP).
 */
export const SARI_SARI_SEED_PRODUCTS: readonly SeedProductInput[] = [
  {
    id: 'prod-001',
    name: 'Lucky Me! Pancit Canton Original 80g',
    barcode: '4807770270017',
    category: 'Instant Noodles',
    unit_price: 15.0,
    cost_price: 12.5,
    initial_stock: 36,
    low_stock_threshold: 10,
  },
  {
    id: 'prod-002',
    name: 'Lucky Me! Instant Mami Beef 55g',
    barcode: '4807770270024',
    category: 'Instant Noodles',
    unit_price: 12.0,
    cost_price: 9.75,
    initial_stock: 30,
    low_stock_threshold: 10,
  },
  {
    id: 'prod-003',
    name: 'Mega Sardines in Tomato Sauce 155g',
    barcode: '4806502350016',
    category: 'Canned Goods',
    unit_price: 26.0,
    cost_price: 22.0,
    initial_stock: 24,
    low_stock_threshold: 6,
  },
  {
    id: 'prod-004',
    name: 'Century Tuna Flakes in Oil 155g',
    barcode: '4800488101018',
    category: 'Canned Goods',
    unit_price: 42.0,
    cost_price: 36.5,
    initial_stock: 18,
    low_stock_threshold: 5,
  },
  {
    id: 'prod-005',
    name: 'Argentina Corned Beef 150g',
    barcode: '4800488102053',
    category: 'Canned Goods',
    unit_price: 40.0,
    cost_price: 34.5,
    initial_stock: 16,
    low_stock_threshold: 5,
  },
  {
    id: 'prod-006',
    name: 'Nescafe 3-in-1 Original Twin Pack 56g',
    barcode: '4800361390812',
    category: 'Beverages',
    unit_price: 16.0,
    cost_price: 13.0,
    initial_stock: 40,
    low_stock_threshold: 12,
  },
  {
    id: 'prod-007',
    name: 'Kopiko Brown 3-in-1 Coffee Sachet 27.5g',
    barcode: '8996001301012',
    category: 'Beverages',
    unit_price: 10.0,
    cost_price: 8.0,
    initial_stock: 48,
    low_stock_threshold: 12,
  },
  {
    id: 'prod-008',
    name: "Nature's Spring Purified Water 500ml",
    barcode: '4806504710016',
    category: 'Beverages',
    unit_price: 15.0,
    cost_price: 10.5,
    initial_stock: 24,
    low_stock_threshold: 8,
  },
  {
    id: 'prod-009',
    name: 'Coca-Cola Mismo 295ml',
    barcode: '4801981110114',
    category: 'Beverages',
    unit_price: 20.0,
    cost_price: 16.0,
    initial_stock: 24,
    low_stock_threshold: 8,
  },
  {
    id: 'prod-010',
    name: 'Milo Activ-Go Chocolate Sachet 24g',
    barcode: '4800361391123',
    category: 'Beverages',
    unit_price: 11.0,
    cost_price: 9.0,
    initial_stock: 36,
    low_stock_threshold: 10,
  },
  {
    id: 'prod-011',
    name: 'Minola Cooking Oil Pouch 250ml',
    barcode: '4800049720115',
    category: 'Cooking Essentials',
    unit_price: 38.0,
    cost_price: 32.0,
    initial_stock: 15,
    low_stock_threshold: 5,
  },
  {
    id: 'prod-012',
    name: 'Silver Swan Soy Sauce Pouch 200ml',
    barcode: '4800344001018',
    category: 'Cooking Essentials',
    unit_price: 14.0,
    cost_price: 11.5,
    initial_stock: 20,
    low_stock_threshold: 6,
  },
  {
    id: 'prod-013',
    name: 'Datu Puti Vinegar Pouch 200ml',
    barcode: '4800344002015',
    category: 'Cooking Essentials',
    unit_price: 12.0,
    cost_price: 9.5,
    initial_stock: 20,
    low_stock_threshold: 6,
  },
  {
    id: 'prod-014',
    name: 'SkyFlakes Crackers Single Pack 25g',
    barcode: '4807770272103',
    category: 'Snacks',
    unit_price: 9.0,
    cost_price: 7.0,
    initial_stock: 30,
    low_stock_threshold: 10,
  },
  {
    id: 'prod-015',
    name: 'Safeguard Pure White Bar Soap 60g',
    barcode: '4902430401012',
    category: 'Household & Care',
    unit_price: 28.0,
    cost_price: 23.0,
    initial_stock: 12,
    low_stock_threshold: 4,
  },
];

interface CountRow {
  count: number;
}

/**
 * Idempotently seeds the 15 sari-sari store items if the catalog is empty.
 *
 * Strictly obeys the commutative delta rule: each product is inserted at
 * current_stock = 0 and its initial stock is applied via
 * `current_stock = current_stock + delta` alongside an immutable
 * `stock_movements` ('RESTOCK') entry and `outbox_mutations` records inside
 * a single atomic transaction.
 *
 * Returns the number of newly seeded products (0 if already seeded).
 */
export async function seedInitialProducts(
  db: TransactionalDatabase
): Promise<number> {
  const existing = await db.getFirstAsync<CountRow>(
    'SELECT COUNT(*) AS count FROM products'
  );

  if ((existing?.count ?? 0) > 0) {
    return 0;
  }

  const now = new Date().toISOString();
  let insertedCount = 0;

  await runWriteTransaction(db, async (txn) => {
    // Re-check inside exclusive transaction to prevent duplicate seeds on race
    const insideCount = await txn.getFirstAsync<CountRow>(
      'SELECT COUNT(*) AS count FROM products'
    );
    if ((insideCount?.count ?? 0) > 0) {
      return;
    }

    for (const item of SARI_SARI_SEED_PRODUCTS) {
      await txn.runAsync(
        `INSERT INTO products (
          id, name, barcode, category, unit_price, cost_price,
          current_stock, low_stock_threshold, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        item.id,
        item.name,
        item.barcode,
        item.category,
        item.unit_price,
        item.cost_price,
        item.low_stock_threshold,
        now
      );

      await txn.runAsync(
        `INSERT INTO outbox_mutations (
          id, entity_table, entity_id, action, payload, queued_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        `outbox-seed-prod-${item.id}`,
        'products',
        item.id,
        'INSERT',
        JSON.stringify({
          id: item.id,
          name: item.name,
          barcode: item.barcode,
          category: item.category,
          unit_price: item.unit_price,
          cost_price: item.cost_price,
          low_stock_threshold: item.low_stock_threshold,
          updated_at: now,
        }),
        now
      );

      if (item.initial_stock !== 0) {
        const movementId = `mov-seed-${item.id}`;

        await txn.runAsync(
          `INSERT INTO stock_movements (
            id, product_id, delta_quantity, reason, created_at
          ) VALUES (?, ?, ?, 'RESTOCK', ?)`,
          movementId,
          item.id,
          item.initial_stock,
          now
        );

        await txn.runAsync(
          `UPDATE products
           SET current_stock = current_stock + ?, updated_at = ?
           WHERE id = ?`,
          item.initial_stock,
          now,
          item.id
        );

        await txn.runAsync(
          `INSERT INTO outbox_mutations (
            id, entity_table, entity_id, action, payload, queued_at
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          `outbox-seed-mov-${item.id}`,
          'stock_movements',
          movementId,
          'STOCK_DELTA',
          JSON.stringify({
            id: movementId,
            product_id: item.id,
            delta_quantity: item.initial_stock,
            reason: 'RESTOCK',
            created_at: now,
          }),
          now
        );
      }

      insertedCount += 1;
    }
  });

  return insertedCount;
}
