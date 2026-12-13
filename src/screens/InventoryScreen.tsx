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
            placeholderTextColor="#64748B"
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
    backgroundColor: '#F5F6F8',
  },
  topPanel: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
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
    color: '#334155',
  },
  integrityBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  integrityBadgeOk: {
    backgroundColor: '#ECFDF5',
  },
  integrityBadgeWarn: {
    backgroundColor: '#FEE2E2',
  },
  integrityText: {
    fontSize: 11,
    fontWeight: '800',
  },
  integrityTextOk: {
    color: '#047857',
  },
  integrityTextWarn: {
    color: '#B91C1C',
  },
  addProductBtn: {
    backgroundColor: '#059669',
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
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    minHeight: 44,
  },
  toggleBtn: {
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    minHeight: 44,
  },
  toggleBtnActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
  },
  toggleTextActive: {
    color: '#92400E',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  statusDismiss: {
    fontSize: 12,
    fontWeight: '900',
    color: '#047857',
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },
  rowCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  rowCardLow: {
    borderColor: '#FCD34D',
  },
  rowCardOut: {
    borderColor: '#FCA5A5',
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
  },
  statusPillOk: {
    backgroundColor: '#ECFDF5',
  },
  statusPillLow: {
    backgroundColor: '#FEF3C7',
  },
  statusPillOut: {
    backgroundColor: '#FEE2E2',
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  statusPillTextOk: {
    color: '#047857',
  },
  statusPillTextLow: {
    color: '#B45309',
  },
  statusPillTextOut: {
    color: '#B91C1C',
  },
  categoryLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  itemName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  priceText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '600',
  },
  priceStrong: {
    fontWeight: '900',
    color: '#0F766E',
  },
  metaText: {
    fontSize: 11,
    color: '#64748B',
  },
  stockBox: {
    minWidth: 72,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  stockBoxOk: {
    backgroundColor: '#ECFDF5',
  },
  stockBoxLow: {
    backgroundColor: '#FEF3C7',
  },
  stockBoxOut: {
    backgroundColor: '#FEE2E2',
  },
  stockNumber: {
    fontSize: 22,
    fontWeight: '900',
    color: '#047857',
  },
  stockNumberLow: {
    color: '#B45309',
  },
  stockNumberOut: {
    color: '#B91C1C',
  },
  stockCaption: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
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
    backgroundColor: '#CCFBF1',
    borderWidth: 1,
    borderColor: '#5EEAD4',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  quickRestockText: {
    color: '#0F766E',
    fontSize: 14,
    fontWeight: '900',
  },
  restockCustomBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: '#0F766E',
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
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustBtnText: {
    color: '#334155',
    fontSize: 17,
    fontWeight: '900',
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
