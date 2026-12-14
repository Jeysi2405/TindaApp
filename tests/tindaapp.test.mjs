import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import {
  computeNextStrictVersion,
  formatApkFileName,
  formatReleaseTitle,
  parseGitHubOwnerRepo,
  parseStrictVersion,
} from '../scripts/bump-version.mjs';

const require = createRequire(import.meta.url);

const { runMigrations } = require('../.expo/test-dist/db/migrations.js');
const { seedInitialProducts, SARI_SARI_SEED_PRODUCTS } = require('../.expo/test-dist/db/seed.js');
const {
  InsufficientStockError,
  adjustProductStock,
  applyStockDelta,
  clearAllStoreData,
  createProduct,
  deleteProduct,
  getProductByBarcode,
  getProductById,
  listCategories,
  listProducts,
  listStockMovements,
  restockProduct,
  verifyStockIntegrity,
} = require('../.expo/test-dist/services/inventoryService.js');
const {
  acknowledgeOutboxMutations,
  getPendingOutboxCount,
  listPendingOutboxMutations,
} = require('../.expo/test-dist/services/outboxService.js');
const {
  getTodaySalesSummary,
  listRecentSales,
  recordSale,
} = require('../.expo/test-dist/services/salesService.js');
const {
  aggregateSalesHistory,
  seedDemoSalesHistory,
} = require('../.expo/test-dist/services/salesAnalyticsService.js');
const {
  buildForecastFeatureVector,
  listCachedRestockSuggestions,
  markSuggestionAsRestocked,
  refreshDemandForecasts,
} = require('../.expo/test-dist/services/forecastService.js');
const {
  checkForAppUpdatesManual,
  compareSemver,
  getLastUpdateCheckResult,
} = require('../.expo/test-dist/services/updateCheckService.js');
const {
  disableOwnerPinLock,
  enableOwnerPinLock,
  getOwnerLockStatus,
  sha256Hex,
  verifyOwnerPin,
} = require('../.expo/test-dist/services/ownerLockService.js');
const {
  escapeCsvCell,
  generateStoreCsvSnapshot,
  getLastBackupMetadata,
  recordLastBackupMetadata,
} = require('../.expo/test-dist/services/backupService.js');
const {
  getSavedThemeMode,
  saveThemeMode,
} = require('../.expo/test-dist/services/themePreferenceService.js');
const {
  getSeenTutorials,
  markTutorialSeen,
  resetSeenTutorials,
} = require('../.expo/test-dist/services/tutorialService.js');
const {
  clearPaymentQrConfig,
  getCachedPaymentQrConfig,
  getPaymentQrConfig,
  resetPaymentQrCache,
  savePaymentQrConfig,
} = require('../.expo/test-dist/services/paymentQrService.js');

/**
 * Wraps Node's real embedded SQLite engine (node:sqlite) into the exact
 * TransactionalDatabase interface used by expo-sqlite in the mobile app.
 */
function createInMemorySqliteAdapter() {
  const raw = new DatabaseSync(':memory:');

  const adapter = {
    async execAsync(source) {
      raw.exec(source);
    },
    async runAsync(source, ...params) {
      const stmt = raw.prepare(source);
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    async getFirstAsync(source, ...params) {
      const stmt = raw.prepare(source);
      const row = stmt.get(...params);
      return row === undefined ? null : { ...row };
    },
    async getAllAsync(source, ...params) {
      const stmt = raw.prepare(source);
      return stmt.all(...params).map((row) => ({ ...row }));
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // Preserve original error
        }
        throw err;
      }
    },
    close() {
      raw.close();
    },
  };

  return adapter;
}

describe('TindaApp Offline SQLite Foundation', () => {
  it('creates all 5 normalized tables with exact required columns and foreign keys', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      const version = await runMigrations(db);
      assert.equal(version, 2);

      // Re-running migrations is idempotent
      const versionAgain = await runMigrations(db);
      assert.equal(versionAgain, 2);

      const expectedColumns = {
        products: [
          'id',
          'name',
          'barcode',
          'category',
          'unit_price',
          'cost_price',
          'current_stock',
          'low_stock_threshold',
          'updated_at',
        ],
        sales: [
          'id',
          'total_amount',
          'cash_received',
          'change_amount',
          'created_at',
        ],
        sale_items: ['id', 'sale_id', 'product_id', 'quantity', 'price_at_sale'],
        stock_movements: [
          'id',
          'product_id',
          'delta_quantity',
          'reason',
          'created_at',
        ],
        outbox_mutations: [
          'id',
          'entity_table',
          'entity_id',
          'action',
          'payload',
          'queued_at',
        ],
        demand_forecasts: [
          'product_id',
          'predicted_7d_demand',
          'recommended_restock_qty',
          'estimated_restock_cost',
          'model_source',
          'history_days',
          'avg_daily_7d',
          'avg_daily_14d',
          'avg_daily_30d',
          'peak_day_of_week',
          'computed_at',
        ],
        app_settings: ['key', 'value', 'updated_at'],
      };

      for (const [table, cols] of Object.entries(expectedColumns)) {
        const info = await db.getAllAsync(`PRAGMA table_info(${table})`);
        const actualCols = info.map((c) => c.name);
        assert.deepEqual(actualCols, cols, `Columns mismatch for ${table}`);
      }

      // Foreign key enforcement must reject orphan sale_items
      await assert.rejects(
        () =>
          db.runAsync(
            `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_at_sale)
             VALUES ('si-bad', 'no-such-sale', 'no-such-prod', 1, 10)`
          ),
        /FOREIGN KEY constraint failed/i
      );

      // CHECK constraint must reject invalid stock_movement reason
      await seedInitialProducts(db);
      await assert.rejects(
        () =>
          db.runAsync(
            `INSERT INTO stock_movements (id, product_id, delta_quantity, reason, created_at)
             VALUES ('m-bad', 'prod-001', 1, 'INVALID_REASON', ?)`,
            new Date().toISOString()
          ),
        /CHECK constraint failed/i
      );
    } finally {
      db.close();
    }
  });

  it('seeds exactly 15 sari-sari store products idempotently with 0 ledger drift', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      const seededFirst = await seedInitialProducts(db);
      assert.equal(seededFirst, 15);
      assert.equal(SARI_SARI_SEED_PRODUCTS.length, 15);

      // Second call must be a no-op
      const seededSecond = await seedInitialProducts(db);
      assert.equal(seededSecond, 0);

      const products = await listProducts(db);
      assert.equal(products.length, 15);

      // Every seeded product must match SUM(stock_movements.delta_quantity)
      const integrity = await verifyStockIntegrity(db);
      assert.equal(integrity.length, 15);
      for (const row of integrity) {
        assert.equal(row.drift, 0, `Drift detected for ${row.product_name}`);
        assert.ok(row.current_stock > 0);
      }

      // Outbox should have 15 product INSERTs + 15 STOCK_DELTA mutations = 30
      const outboxCount = await getPendingOutboxCount(db);
      assert.equal(outboxCount, 30);
    } finally {
      db.close();
    }
  });

  it('applies commutative delta stock updates (+RESTOCK, +/-ADJUSTMENT) and records ledger + outbox', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      const before = await getProductById(db, 'prod-001');
      assert.ok(before);

      const restockRes = await restockProduct(db, 'prod-001', 10);
      assert.equal(restockRes.updatedStock, before.current_stock + 10);
      assert.equal(restockRes.movement.delta_quantity, 10);
      assert.equal(restockRes.movement.reason, 'RESTOCK');

      const adjustRes = await adjustProductStock(db, 'prod-001', -3);
      assert.equal(adjustRes.updatedStock, before.current_stock + 7);
      assert.equal(adjustRes.movement.delta_quantity, -3);
      assert.equal(adjustRes.movement.reason, 'ADJUSTMENT');

      // Zero delta must fail
      await assert.rejects(
        () =>
          applyStockDelta(db, {
            productId: 'prod-001',
            deltaQuantity: 0,
            reason: 'ADJUSTMENT',
          }),
        /non-zero integer/i
      );

      // Creating a new product with initial stock also obeys commutative ledger
      const created = await createProduct(db, {
        name: 'Bear Brand Swak Pack 33g',
        barcode: '4800361399999',
        category: 'Beverages',
        unitPrice: 15,
        costPrice: 12.5,
        initialStock: 20,
      });
      assert.equal(created.current_stock, 20);

      const integrity = await verifyStockIntegrity(db);
      for (const row of integrity) {
        assert.equal(row.drift, 0);
      }
    } finally {
      db.close();
    }
  });

  it('commits POS sales atomically with negative deltas and rolls back completely on insufficient stock', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      const p1Before = await getProductById(db, 'prod-001'); // ₱15.00, stock 36
      const p3Before = await getProductById(db, 'prod-003'); // ₱26.00, stock 24

      // Valid multi-item sale (2x Pancit Canton = ₱30 + 1x Mega Sardines = ₱26 -> Total ₱56)
      const saleResult = await recordSale(db, {
        items: [
          { productId: 'prod-001', quantity: 2 },
          { productId: 'prod-003', quantity: 1 },
        ],
        cashReceived: 100,
      });

      assert.equal(saleResult.sale.total_amount, 56);
      assert.equal(saleResult.sale.cash_received, 100);
      assert.equal(saleResult.sale.change_amount, 44);
      assert.equal(saleResult.items.length, 2);

      const p1After = await getProductById(db, 'prod-001');
      const p3After = await getProductById(db, 'prod-003');
      assert.equal(p1After.current_stock, p1Before.current_stock - 2);
      assert.equal(p3After.current_stock, p3Before.current_stock - 1);

      // Failing multi-item sale: item 1 is valid, item 2 exceeds available stock
      const outboxBeforeRollback = await getPendingOutboxCount(db);
      const movementsBeforeRollback = (await listStockMovements(db, 200)).length;

      await assert.rejects(
        () =>
          recordSale(db, {
            items: [
              { productId: 'prod-001', quantity: 5 },
              { productId: 'prod-003', quantity: 999 },
            ],
            cashReceived: 50000,
          }),
        InsufficientStockError
      );

      // Verify full atomic rollback: prod-001 stock, sales count, movements, and outbox unchanged
      const p1AfterRollback = await getProductById(db, 'prod-001');
      assert.equal(p1AfterRollback.current_stock, p1After.current_stock);
      assert.equal(await getPendingOutboxCount(db), outboxBeforeRollback);
      assert.equal(
        (await listStockMovements(db, 200)).length,
        movementsBeforeRollback
      );

      const recentSales = await listRecentSales(db, 10);
      assert.equal(recentSales.length, 1);
      assert.equal(recentSales[0].items.length, 2);

      const todaySummary = await getTodaySalesSummary(db);
      assert.equal(todaySummary.salesCount, 1);
      assert.equal(todaySummary.totalRevenue, 56);
      assert.equal(todaySummary.totalUnitsSold, 3);
      // Profit: 2*(15 - 12.5) + 1*(26 - 22) = 5 + 4 = 9
      assert.equal(todaySummary.estimatedProfit, 9);

      // Verify zero ledger drift after all operations + rollback
      const integrity = await verifyStockIntegrity(db);
      for (const row of integrity) {
        assert.equal(row.drift, 0);
      }

      // Verify outbox acknowledgment removes synced rows cleanly
      const pending = await listPendingOutboxMutations(db, 5);
      assert.equal(pending.length, 5);
      const removed = await acknowledgeOutboxMutations(
        db,
        pending.map((m) => m.id)
      );
      assert.equal(removed, 5);
      assert.equal(await getPendingOutboxCount(db), outboxBeforeRollback - 5);
    } finally {
      db.close();
    }
  });

  it('serializes concurrent sales cleanly without SQLITE_BUSY or stock drift', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      const before = await getProductById(db, 'prod-007'); // Kopiko Brown, stock 48, ₱10
      const concurrentSales = Array.from({ length: 10 }, () =>
        recordSale(db, {
          items: [{ productId: 'prod-007', quantity: 2 }],
          cashReceived: 20,
        })
      );

      await Promise.all(concurrentSales);

      const after = await getProductById(db, 'prod-007');
      assert.equal(after.current_stock, before.current_stock - 20);

      const integrity = await verifyStockIntegrity(db);
      for (const row of integrity) {
        assert.equal(row.drift, 0);
      }
    } finally {
      db.close();
    }
  });

  it('supports barcode lookup, Add Product, low-stock threshold alerts, and Daily Summary updates', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      // Lookup seeded item by barcode (Lucky Me! Pancit Canton)
      const scanned = await getProductByBarcode(db, '4807770270017');
      assert.ok(scanned);
      assert.equal(scanned.id, 'prod-001');

      // Add a new product via Add Product form service
      const added = await createProduct(db, {
        name: 'Piattos Cheese 40g',
        barcode: '4800016644801',
        category: 'Snacks',
        unitPrice: 18,
        costPrice: 14.5,
        initialStock: 6,
        lowStockThreshold: 5,
      });
      assert.equal(added.current_stock, 6);

      // Duplicate barcode should be rejected cleanly by UNIQUE constraint
      await assert.rejects(
        () =>
          createProduct(db, {
            name: 'Duplicate Barcode Item',
            barcode: '4800016644801',
            category: 'Snacks',
            unitPrice: 10,
            costPrice: 8,
            initialStock: 5,
          }),
        /UNIQUE constraint failed/i
      );

      // Initially 0 low-stock items
      const lowBefore = await listProducts(db, { lowStockOnly: true });
      assert.equal(lowBefore.length, 0);

      // Sell 2 packs -> stock drops from 6 to 4 (<= low_stock_threshold 5)
      await recordSale(db, {
        items: [{ productId: added.id, quantity: 2 }],
        cashReceived: 50,
      });

      const lowAfterSale = await listProducts(db, { lowStockOnly: true });
      assert.equal(lowAfterSale.length, 1);
      assert.equal(lowAfterSale[0].id, added.id);
      assert.equal(lowAfterSale[0].current_stock, 4);

      const summary = await getTodaySalesSummary(db);
      assert.equal(summary.salesCount, 1);
      assert.equal(summary.totalRevenue, 36);

      // Quick Restock (+10) lifts item back above threshold (4 -> 14)
      const restocked = await restockProduct(db, added.id, 10);
      assert.equal(restocked.updatedStock, 14);
      const lowAfterRestock = await listProducts(db, { lowStockOnly: true });
      assert.equal(lowAfterRestock.length, 0);

      // Confirm 0 ledger drift across all 16 items
      const integrity = await verifyStockIntegrity(db);
      assert.equal(integrity.length, 16);
      for (const row of integrity) {
        assert.equal(row.drift, 0);
      }
    } finally {
      db.close();
    }
  });

  it('aggregates 7d/14d/30d sliding windows, runs LiteRT vs WMA fallback, and logs Mark as Restocked deltas', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      const refDate = new Date('2026-12-13T12:00:00.000Z');
      const seeded = await seedDemoSalesHistory(db, refDate);
      assert.equal(seeded.salesCreated, 21);
      assert.ok(seeded.unitsSold > 0);

      // Verify sliding window aggregation across all 15 products
      const analyticsMap = await aggregateSalesHistory(db, {
        referenceDate: refDate,
      });
      assert.equal(analyticsMap.size, 15);

      const fastMover = analyticsMap.get('prod-001');
      assert.ok(fastMover);
      assert.equal(fastMover.historySpanDays, 21);
      assert.equal(fastMover.dailySales14d.length, 14);
      assert.ok(fastMover.totalUnits7d > 0);
      assert.ok(fastMover.totalUnits14d >= fastMover.totalUnits7d);
      assert.ok(fastMover.totalUnits30d >= fastMover.totalUnits14d);
      assert.equal(fastMover.dayOfWeekTrends.length, 7);
      assert.ok(fastMover.peakDayOfWeek !== null);
      assert.equal(buildForecastFeatureVector(fastMover).length, 21);

      // Sparse product (prod-015) has 0 days history
      const sparse = analyticsMap.get('prod-015');
      assert.ok(sparse);
      assert.equal(sparse.historySpanDays, 0);

      // Mock LiteRT backend simulating compiled model inference for >=14d products
      const invokedProductIds = [];
      const mockLiteRtBackend = {
        async isAvailable() {
          return true;
        },
        async predictBatch(featureMap) {
          const out = {};
          for (const [id, vec] of Object.entries(featureMap)) {
            assert.equal(vec.length, 21);
            invokedProductIds.push(id);
            const sum14 = vec.slice(0, 14).reduce((a, b) => a + b, 0);
            out[id] = Number(((sum14 / 14) * 7).toFixed(2));
          }
          return out;
        },
      };

      const refreshed = await refreshDemandForecasts(db, {
        backend: mockLiteRtBackend,
        referenceDate: refDate,
      });

      assert.equal(refreshed.litertCount, 10);
      assert.equal(refreshed.wmaFallbackCount, 5);
      assert.equal(invokedProductIds.length, 10);

      const cached = await listCachedRestockSuggestions(db);
      assert.equal(cached.length, 15);

      // Top suggestion should be urgent and need restocking
      const top = cached[0];
      assert.ok(top.recommended_restock_qty > 0);
      assert.ok(top.estimated_restock_cost > 0);
      assert.equal(top.model_source, 'LITERT');

      // Tap "Mark as Restocked" and verify commutative delta + zero drift
      const stockBefore = top.current_stock;
      const qtyToAdd = top.recommended_restock_qty;
      const restockRes = await markSuggestionAsRestocked(
        db,
        top.product_id,
        qtyToAdd
      );
      assert.equal(restockRes.updatedStock, stockBefore + qtyToAdd);
      assert.equal(restockRes.movement.reason, 'RESTOCK');
      assert.equal(restockRes.movement.delta_quantity, qtyToAdd);

      const afterCache = await listCachedRestockSuggestions(db);
      const updatedTop = afterCache.find(
        (item) => item.product_id === top.product_id
      );
      assert.ok(updatedTop);
      assert.equal(updatedTop.current_stock, stockBefore + qtyToAdd);
      assert.equal(updatedTop.recommended_restock_qty, 0);

      const integrity = await verifyStockIntegrity(db);
      for (const row of integrity) {
        assert.equal(row.drift, 0, `Drift detected for ${row.product_name}`);
      }
    } finally {
      db.close();
    }
  });

  it('performs optional manual app update checks without failing offline', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      assert.equal(compareSemver('1.0.0', '1.2.0') > 0, true);
      assert.equal(compareSemver('1.0.0', '1.0.0'), 0);

      // Offline simulation (network throws)
      const offlineRes = await checkForAppUpdatesManual(db, {
        currentVersion: '1.0.0',
        fetchImpl: async () => {
          throw new Error('Network unavailable');
        },
      });
      assert.equal(offlineRes.status, 'OFFLINE_OR_UNREACHABLE');
      assert.equal(offlineRes.updateAvailable, false);

      const persisted = await getLastUpdateCheckResult(db);
      assert.ok(persisted);
      assert.equal(persisted.status, 'OFFLINE_OR_UNREACHABLE');

      // Update available simulation
      const newerRes = await checkForAppUpdatesManual(db, {
        currentVersion: '1.0.0',
        fetchImpl: async () =>
          new Response(JSON.stringify({ tag_name: 'v1.3.0' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      });
      assert.equal(newerRes.status, 'UPDATE_AVAILABLE');
      assert.equal(newerRes.latestVersion, '1.3.0');
      assert.equal(newerRes.updateAvailable, true);

      // /releases/latest 404 fallback to /releases with spaced APK URL and GitHub headers
      const requestedUrls = [];
      const seenHeaders = [];
      const fallbackRes = await checkForAppUpdatesManual(db, {
        currentVersion: '1.0.0',
        manifestUrl: 'https://api.github.com/repos/Jeysi2405/TindaApp/releases/latest',
        fetchImpl: async (url, init) => {
          requestedUrls.push(String(url));
          seenHeaders.push(init?.headers ?? {});
          if (String(url).endsWith('/releases/latest')) {
            return new Response(JSON.stringify({ message: 'Not Found' }), {
              status: 404,
            });
          }
          return new Response(
            JSON.stringify([
              {
                tag_name: 'v1.0.0',
                name: 'Tinda App v1.0.0',
                draft: false,
                published_at: '2026-12-13T10:00:00Z',
                assets: [
                  {
                    name: 'Tinda.App.v1.0.0.apk',
                    browser_download_url:
                      'https://github.com/Jeysi2405/TindaApp/releases/download/v1.0.0/Tinda.App.v1.0.0.apk',
                    size: 115000000,
                  },
                ],
              },
              {
                tag_name: 'v1.0.1',
                name: 'Tinda App v1.0.1',
                body: 'Fast streaming updates & settings polish.',
                draft: false,
                prerelease: true,
                published_at: '2026-12-13T15:00:00Z',
                assets: [
                  {
                    name: 'Tinda App v1.0.1.apk',
                    browser_download_url:
                      'https://github.com/Jeysi2405/TindaApp/releases/download/v1.0.1/Tinda App v1.0.1.apk',
                    size: 116000000,
                  },
                ],
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        },
      });
      assert.equal(requestedUrls.length, 2);
      assert.equal(
        requestedUrls[1],
        'https://api.github.com/repos/Jeysi2405/TindaApp/releases?per_page=10'
      );
      assert.equal(seenHeaders[0].Accept, 'application/vnd.github+json');
      assert.equal(seenHeaders[0]['User-Agent'], 'TindaApp');
      assert.equal(fallbackRes.status, 'UPDATE_AVAILABLE');
      assert.equal(fallbackRes.latestVersion, '1.0.1');
      assert.equal(fallbackRes.releaseTitle, 'Tinda App v1.0.1');
      assert.equal(fallbackRes.apkFileName, 'Tinda App v1.0.1.apk');
      assert.equal(
        fallbackRes.apkDownloadUrl,
        'https://github.com/Jeysi2405/TindaApp/releases/download/v1.0.1/Tinda%20App%20v1.0.1.apk'
      );

      // Private repo / no releases returns friendly message without raw HTTP 404
      const privateRes = await checkForAppUpdatesManual(db, {
        currentVersion: '1.0.1',
        manifestUrl: 'https://api.github.com/repos/Jeysi2405/TindaApp/releases/latest',
        fetchImpl: async () => new Response('Not Found', { status: 404 }),
      });
      assert.equal(privateRes.status, 'OFFLINE_OR_UNREACHABLE');
      assert.equal(privateRes.message.includes('404'), false);
    } finally {
      db.close();
    }
  });

  it('enforces strict single-digit rollover versioning and release naming format', () => {
    assert.equal(computeNextStrictVersion('1.0.0'), '1.0.1');
    assert.equal(computeNextStrictVersion('1.0.9'), '1.1.0');
    assert.equal(computeNextStrictVersion('1.1.9'), '1.2.0');
    assert.equal(computeNextStrictVersion('1.9.9'), '2.0.0');
    assert.throws(() => parseStrictVersion('1.0.10'), /single digit 0-9/i);
    assert.equal(formatReleaseTitle('1.0.1'), 'Tinda App v1.0.1');
    assert.equal(formatApkFileName('1.0.1'), 'Tinda App v1.0.1.apk');
    assert.equal(
      parseGitHubOwnerRepo('https://github.com/Jeysi2405/TindaApp.git'),
      'Jeysi2405/TindaApp'
    );
  });

  it('defends against SQL injection via strict parameterized queries across search, barcode, and writes', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      const injectedSearch = await listProducts(db, {
        search: "'; DROP TABLE products; --",
      });
      assert.equal(injectedSearch.length, 0);

      const injectedBarcode = await getProductByBarcode(db, "' OR '1'='1");
      assert.equal(injectedBarcode, null);

      const trickyName = "Sardines'); DELETE FROM products; --";
      const created = await createProduct(db, {
        name: trickyName,
        barcode: "999'; DROP TABLE sales; --",
        category: 'Canned Goods',
        unitPrice: 25,
        costPrice: 20,
        initialStock: 5,
      });
      assert.equal(created.name, trickyName);

      // All 15 seeded + 1 newly created products must remain intact
      const all = await listProducts(db);
      assert.equal(all.length, 16);
    } finally {
      db.close();
    }
  });

  it('hashes Owner PIN with salted SHA-256 and enforces verification before disabling', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);

      // Standard RFC 6234 SHA-256 test vector
      assert.equal(
        sha256Hex('abc'),
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );

      const initial = await getOwnerLockStatus(db);
      assert.equal(initial.enabled, false);

      const enabled = await enableOwnerPinLock(db, '2580', true);
      assert.equal(enabled.enabled, true);
      assert.equal(enabled.biometricEnabled, true);
      assert.equal(enabled.pinLength, 4);

      // Plaintext PIN must never appear in stored app_settings row
      const rawSetting = await db.getFirstAsync(
        'SELECT value FROM app_settings WHERE key = ?',
        'owner_lock_config_v1'
      );
      assert.ok(rawSetting);
      assert.equal(rawSetting.value.includes('2580'), false);

      assert.equal(await verifyOwnerPin(db, '2580'), true);
      assert.equal(await verifyOwnerPin(db, '0000'), false);

      await assert.rejects(
        () => disableOwnerPinLock(db, '9999'),
        /Incorrect PIN/i
      );

      const disabled = await disableOwnerPinLock(db, '2580');
      assert.equal(disabled.enabled, false);
    } finally {
      db.close();
    }
  });

  it('generates RFC-4180 CSV store backups with formula-injection neutralization and persists metadata', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      await createProduct(db, {
        name: '=SUM(A1:A5), "Special" Pack',
        barcode: '4801112223334',
        category: 'Snacks',
        unitPrice: 12,
        costPrice: 9,
        initialStock: 10,
      });

      await recordSale(db, {
        items: [{ productId: 'prod-001', quantity: 2 }],
        cashReceived: 50,
      });

      assert.equal(
        escapeCsvCell('=CMD()', { isNumeric: false }),
        "'=CMD()"
      );
      assert.equal(escapeCsvCell(-2, { isNumeric: true }), '-2');

      const bundle = await generateStoreCsvSnapshot(
        db,
        new Date('2026-12-13T14:30:00.000Z')
      );
      assert.equal(bundle.productCount, 16);
      assert.equal(bundle.saleCount, 1);
      assert.ok(bundle.movementCount >= 17);
      assert.ok(bundle.csvContent.includes('[PRODUCTS]'));
      assert.ok(bundle.csvContent.includes('[SALES]'));
      assert.ok(bundle.csvContent.includes('[SALE_ITEMS]'));
      assert.ok(bundle.csvContent.includes('[STOCK_MOVEMENTS]'));
      assert.ok(
        bundle.csvContent.includes('"\'=SUM(A1:A5), ""Special"" Pack"')
      );
      assert.ok(bundle.csvContent.includes(',-2,SALE,'));

      await recordLastBackupMetadata(db, {
        format: 'CSV',
        fileName: bundle.fileName,
        locationLabel: `Downloads/TindaApp/${bundle.fileName}`,
        bytesWritten: bundle.csvContent.length,
        exportedAt: '2026-12-13T14:30:00.000Z',
      });
      const meta = await getLastBackupMetadata(db);
      assert.ok(meta);
      assert.equal(meta.fileName, bundle.fileName);
    } finally {
      db.close();
    }
  });

  it('persists Pitch Black Dark (default) and Light theme preferences in app_settings', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      assert.equal(await getSavedThemeMode(db), 'dark');

      await saveThemeMode(db, 'light');
      assert.equal(await getSavedThemeMode(db), 'light');

      await saveThemeMode(db, 'dark');
      assert.equal(await getSavedThemeMode(db), 'dark');
    } finally {
      db.close();
    }
  });

  it('safely deletes/archives products without breaking historical sales or stock ledger integrity', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      await runMigrations(db);
      await seedInitialProducts(db);

      // 1. Product with zero history (initialStock: 0) can be cleanly hard-deleted
      const ephemeral = await createProduct(db, {
        name: 'Temporary Promo Sachet 10g',
        barcode: '4800999000111',
        category: 'Promo',
        unitPrice: 5,
        costPrice: 3,
        initialStock: 0,
      });
      const hardRes = await deleteProduct(db, ephemeral.id);
      assert.equal(hardRes.archived, false);
      assert.equal(await getProductById(db, ephemeral.id), null);

      // 2. Product with sales & stock movement history is archived cleanly (FK safe)
      const target = await getProductById(db, 'prod-001');
      assert.ok(target);
      await recordSale(db, {
        items: [{ productId: target.id, quantity: 2 }],
        cashReceived: 50,
      });
      await refreshDemandForecasts(db);

      const archiveRes = await deleteProduct(db, target.id);
      assert.equal(archiveRes.archived, true);

      // Hidden from active product list, barcode lookup, and cached restock list
      const activeProducts = await listProducts(db);
      assert.equal(activeProducts.some((p) => p.id === target.id), false);
      assert.equal(await getProductByBarcode(db, target.barcode), null);

      const cachedForecasts = await listCachedRestockSuggestions(db);
      assert.equal(
        cachedForecasts.some((s) => s.product_id === target.id),
        false
      );

      // Freed barcode can be reused on a newly created product
      const readded = await createProduct(db, {
        name: 'Lucky Me! New Pack 60g',
        barcode: target.barcode,
        category: 'Instant Noodles',
        unitPrice: 16,
        costPrice: 13,
        initialStock: 10,
      });
      assert.equal(readded.barcode, target.barcode);
      assert.ok((await listCategories(db)).includes('Instant Noodles'));

      // Historical sale receipt remains 100% intact with product name
      const sales = await listRecentSales(db, 5);
      assert.equal(sales.length, 1);
      assert.equal(sales[0].items[0].product_id, target.id);
      assert.equal(sales[0].items[0].product_name, target.name);

      // Zero drift across entire stock ledger
      const integrity = await verifyStockIntegrity(db);
      for (const row of integrity) {
        assert.equal(row.drift, 0, `Drift detected for ${row.product_name}`);
      }
    } finally {
      db.close();
    }
  });

  it('initializes with a clean empty database, clears all store data safely, and persists per-screen tutorial state', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      // Verify startup entry point does not auto-seed demo data
      const dbIndexSrc = fs.readFileSync(
        new URL('../src/db/index.ts', import.meta.url),
        'utf8'
      );
      assert.equal(/await\s+seedInitialProducts\s*\(/.test(dbIndexSrc), false);

      const schemaVersion = await runMigrations(db);
      assert.equal(schemaVersion, 2);
      assert.equal((await listProducts(db)).length, 0);
      assert.equal((await listRecentSales(db, 10)).length, 0);
      assert.equal((await listStockMovements(db, 10)).length, 0);
      assert.equal((await listCachedRestockSuggestions(db)).length, 0);

      // Save user prefs + mark tutorials seen
      await saveThemeMode(db, 'light');
      await markTutorialSeen(db, 'pos');
      const seenAfterPos = await markTutorialSeen(db, 'inventory');
      assert.equal(seenAfterPos.pos, true);
      assert.equal(seenAfterPos.inventory, true);
      assert.equal(seenAfterPos.settings, undefined);

      // Opt-in demo load + sale, then Clear All Data
      await seedInitialProducts(db);
      await recordSale(db, {
        items: [{ productId: 'prod-001', quantity: 2 }],
        cashReceived: 50,
      });
      await refreshDemandForecasts(db);

      await clearAllStoreData(db);

      assert.equal((await listProducts(db)).length, 0);
      assert.equal((await listRecentSales(db, 10)).length, 0);
      assert.equal((await listStockMovements(db, 10)).length, 0);
      assert.equal((await listCachedRestockSuggestions(db)).length, 0);
      assert.equal(await getPendingOutboxCount(db), 0);

      // Theme & tutorial prefs remain preserved after Clear All Data
      assert.equal(await getSavedThemeMode(db), 'light');
      const seenStill = await getSeenTutorials(db);
      assert.equal(seenStill.pos, true);
      assert.equal(seenStill.inventory, true);

      // Resetting a single screen tutorial clears only that screen
      const afterResetOne = await resetSeenTutorials(db, 'pos');
      assert.equal(afterResetOne.pos, undefined);
      assert.equal(afterResetOne.inventory, true);
    } finally {
      db.close();
    }
  });

  it('persists, caches, and clears store Payment QR settings offline in app_settings', async () => {
    const db = createInMemorySqliteAdapter();
    try {
      resetPaymentQrCache();
      await runMigrations(db);
      assert.equal(await getPaymentQrConfig(db), null);
      assert.equal(getCachedPaymentQrConfig(), null);

      const saved = await savePaymentQrConfig(db, {
        imageUri: 'file:///data/user/0/com.tindaapp.app/files/store_qr_1.png',
        provider: 'GCash',
        accountName: 'Aling Nena Store',
        accountNumber: '0917 123 4567',
      });
      assert.equal(saved.provider, 'GCash');
      assert.equal(saved.accountName, 'Aling Nena Store');
      assert.equal(saved.accountNumber, '0917 123 4567');
      assert.equal(getCachedPaymentQrConfig()?.imageUri, saved.imageUri);

      resetPaymentQrCache();
      const loaded = await getPaymentQrConfig(db);
      assert.ok(loaded);
      assert.equal(loaded.imageUri, saved.imageUri);
      assert.equal(loaded.provider, 'GCash');

      await clearPaymentQrConfig(db);
      assert.equal(getCachedPaymentQrConfig(), null);
      assert.equal(await getPaymentQrConfig(db), null);
    } finally {
      db.close();
    }
  });
});
