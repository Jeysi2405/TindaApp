import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AddProductModal, StockDeltaModal } from '../components';
import {
  applyStockDelta,
  createProduct,
  formatPeso,
  listCategories,
  listProducts,
  restockProduct,
  verifyStockIntegrity,
  type CreateProductInput,
} from '../services';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import type { Product, StockMovementReason } from '../types/models';

export interface InventoryScreenProps {
  refreshSignal: number;
  initialLowStockOnly?: boolean;
  onDataMutated: () => void;
}

export function InventoryScreen({
  refreshSignal,
  initialLowStockOnly = false,
  onDataMutated,
}: InventoryScreenProps) {
  const db = useSQLiteContext();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(initialLowStockOnly);
  const [driftCount, setDriftCount] = useState(0);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [modalReason, setModalReason] =
    useState<Exclude<StockMovementReason, 'SALE'>>('RESTOCK');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listProducts(db, { search, lowStockOnly }),
      listCategories(db),
      verifyStockIntegrity(db),
    ])
      .then(([rows, cats, integrity]) => {
        if (!cancelled) {
          setProducts(rows);
          setCategories(cats);
          setDriftCount(integrity.filter((r) => r.drift !== 0).length);
        }
      })
      .catch((err) => {
        console.error('Failed to load inventory:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, search, lowStockOnly, refreshSignal]);

  const handleOpenDeltaModal = (
    product: Product,
    reason: Exclude<StockMovementReason, 'SALE'>
  ) => {
    setActiveProduct(product);
    setModalReason(reason);
  };

  const handleQuickRestock = useCallback(
    async (product: Product, quantity: number) => {
      try {
        const res = await restockProduct(db, product.id, quantity);
        onDataMutated();
        setStatusMessage(
          `Restocked +${quantity} • ${product.name} (Stock now: ${res.updatedStock})`
        );
      } catch (err) {
        Alert.alert(
          'Restock Failed',
          err instanceof Error ? err.message : 'Unable to update stock.'
        );
      }
    },
    [db, onDataMutated]
  );

  const handleApplyDelta = useCallback(
    async (
      productId: string,
      deltaQuantity: number,
      reason: Exclude<StockMovementReason, 'SALE'>
    ) => {
      const res = await applyStockDelta(db, {
        productId,
        deltaQuantity,
        reason,
      });
      onDataMutated();
      setStatusMessage(
        `Applied ${deltaQuantity > 0 ? `+${deltaQuantity}` : deltaQuantity} (${reason}) • Stock now: ${res.updatedStock}`
      );
    },
    [db, onDataMutated]
  );

  const handleCreateProduct = useCallback(
    async (input: CreateProductInput) => {
      const created = await createProduct(db, input);
      onDataMutated();
      setStatusMessage(
        `Added "${created.name}" (${formatPeso(created.unit_price)}, Stock: ${created.current_stock})`
      );
    },
    [db, onDataMutated]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topPanel}>
        <View style={styles.headerRow}>
          <View style={styles.headerMeta}>
            <Text style={styles.summaryText}>{products.length} items</Text>
            <View
              style={[
                styles.integrityBadge,
                driftCount === 0
                  ? styles.integrityBadgeOk
                  : styles.integrityBadgeWarn,
              ]}
            >
              <Text
                style={[
                  styles.integrityText,
                  driftCount === 0
                    ? styles.integrityTextOk
                    : styles.integrityTextWarn,
                ]}
              >
                {driftCount === 0
                  ? 'Ledger: 0 Drift'
                  : `Ledger Drift: ${driftCount}`}
              </Text>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.addProductBtn,
              pressed && styles.btnPressed,
            ]}
            onPress={() => setAddModalOpen(true)}
            accessibilityRole="button"
          >
            <Text style={styles.addProductText}>+ Add Product</Text>
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search product or barcode..."
            placeholderTextColor={DARK_THEME.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          <Pressable
            style={[styles.toggleBtn, lowStockOnly && styles.toggleBtnActive]}
            onPress={() => setLowStockOnly((v) => !v)}
          >
            <Text
              style={[
                styles.toggleText,
                lowStockOnly && styles.toggleTextActive,
              ]}
            >
              {lowStockOnly ? 'Low Stock ✓' : 'Low Stock'}
            </Text>
          </Pressable>
        </View>

        {statusMessage ? (
          <Pressable
            style={styles.statusBanner}
            onPress={() => setStatusMessage(null)}
          >
            <Text style={styles.statusBannerText} numberOfLines={2}>
              {statusMessage}
            </Text>
            <Text style={styles.statusDismiss}>OK</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isOut = item.current_stock <= 0;
          const isLow =
            !isOut && item.current_stock <= item.low_stock_threshold;
          return (
            <View
              style={[
                styles.rowCard,
                isOut && styles.rowCardOut,
                isLow && styles.rowCardLow,
              ]}
            >
              <View style={styles.rowHeader}>
                <View style={styles.infoBlock}>
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.statusPill,
                        isOut
                          ? styles.statusPillOut
                          : isLow
                            ? styles.statusPillLow
                            : styles.statusPillOk,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          isOut
                            ? styles.statusPillTextOut
                            : isLow
                              ? styles.statusPillTextLow
                              : styles.statusPillTextOk,
                        ]}
                      >
                        {isOut
                          ? 'OUT OF STOCK'
                          : isLow
                            ? 'LOW STOCK'
                            : 'IN STOCK'}
                      </Text>
                    </View>
                    <Text style={styles.categoryLabel} numberOfLines={1}>
                      {item.category}
                    </Text>
                  </View>

                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.priceText}>
                    Price: <Text style={styles.priceStrong}>{formatPeso(item.unit_price)}</Text>{' '}
                    • Cost: {formatPeso(item.cost_price)}
                  </Text>
                  <Text style={styles.metaText}>
                    Alert ≤ {item.low_stock_threshold} • Barcode:{' '}
                    {item.barcode ?? 'None'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.stockBox,
                    isOut
                      ? styles.stockBoxOut
                      : isLow
                        ? styles.stockBoxLow
                        : styles.stockBoxOk,
                  ]}
                >
                  <Text
                    style={[
                      styles.stockNumber,
                      isOut && styles.stockNumberOut,
                      isLow && styles.stockNumberLow,
                    ]}
                  >
                    {item.current_stock}
                  </Text>
                  <Text style={styles.stockCaption}>in stock</Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.quickRestockBtn,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => {
                    handleQuickRestock(item, 1).catch((err) => {
                      console.error('Quick restock +1 error:', err);
                    });
                  }}
                >
                  <Text style={styles.quickRestockText}>+1</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.quickRestockBtn,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => {
                    handleQuickRestock(item, 10).catch((err) => {
                      console.error('Quick restock +10 error:', err);
                    });
                  }}
                >
                  <Text style={styles.quickRestockText}>+10</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.restockCustomBtn,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => handleOpenDeltaModal(item, 'RESTOCK')}
                >
                  <Text style={styles.restockCustomText}>Quick Restock (+)</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.adjustBtn,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => handleOpenDeltaModal(item, 'ADJUSTMENT')}
                >
                  <Text style={styles.adjustBtnText}>±</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {lowStockOnly
                ? 'All items are stocked above their low-stock threshold.'
                : 'No products match this filter.'}
            </Text>
          </View>
        }
      />

      <StockDeltaModal
        key={`${activeProduct?.id ?? 'none'}-${modalReason}`}
        visible={activeProduct !== null}
        product={activeProduct}
        initialReason={modalReason}
        onClose={() => setActiveProduct(null)}
        onApplyDelta={handleApplyDelta}
      />

      <AddProductModal
        visible={addModalOpen}
        existingCategories={categories}
        onClose={() => setAddModalOpen(false)}
        onCreateProduct={handleCreateProduct}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  topPanel: {
    backgroundColor: DARK_THEME.surface,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  integrityBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  integrityBadgeOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  integrityBadgeWarn: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  integrityText: {
    fontSize: 11,
    fontWeight: '800',
  },
  integrityTextOk: {
    color: DARK_THEME.okText,
  },
  integrityTextWarn: {
    color: DARK_THEME.dangerText,
  },
  addProductBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    paddingHorizontal: 14,
    minHeight: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addProductText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  btnPressed: {
    opacity: 0.85,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    color: DARK_THEME.textPrimary,
    minHeight: 44,
  },
  toggleBtn: {
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    minHeight: 44,
  },
  toggleBtnActive: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  toggleTextActive: {
    color: DARK_THEME.warnText,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.okText,
  },
  statusDismiss: {
    fontSize: 12,
    fontWeight: '900',
    color: DARK_THEME.okText,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  rowCard: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 10,
  },
  rowCardLow: {
    borderColor: DARK_THEME.warnBorder,
  },
  rowCardOut: {
    borderColor: DARK_THEME.dangerBorder,
  },
  rowHeader: {
    flexDirection: 'row',
    gap: 10,
  },
  infoBlock: {
    flex: 1,
    gap: 3,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusPillOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  statusPillLow: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  statusPillOut: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  statusPillTextOk: {
    color: DARK_THEME.okText,
  },
  statusPillTextLow: {
    color: DARK_THEME.warnText,
  },
  statusPillTextOut: {
    color: DARK_THEME.dangerText,
  },
  categoryLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  priceText: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    fontWeight: '600',
  },
  priceStrong: {
    fontWeight: '900',
    color: DARK_THEME.accentBright,
  },
  metaText: {
    fontSize: 11,
    color: DARK_THEME.textMuted,
  },
  stockBox: {
    minWidth: 72,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
  },
  stockBoxOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  stockBoxLow: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  stockBoxOut: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  stockNumber: {
    fontSize: 22,
    fontWeight: '900',
    color: DARK_THEME.okText,
  },
  stockNumberLow: {
    color: DARK_THEME.warnText,
  },
  stockNumberOut: {
    color: DARK_THEME.dangerText,
  },
  stockCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quickRestockBtn: {
    minWidth: 48,
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  quickRestockText: {
    color: DARK_THEME.accentBright,
    fontSize: 14,
    fontWeight: '900',
  },
  restockCustomBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: DARK_THEME.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  restockCustomText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  adjustBtn: {
    minWidth: 44,
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustBtnText: {
    color: DARK_THEME.textPrimary,
    fontSize: 17,
    fontWeight: '900',
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: DARK_THEME.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
