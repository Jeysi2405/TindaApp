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
import {
  AddProductModal,
  AnimatedPop,
  FadeSlideIn,
  ScalePressable,
  StockDeltaModal,
} from '../components';
import {
  applyStockDelta,
  createProduct,
  formatPeso,
  listCategories,
  listProducts,
  restockProduct,
  type CreateProductInput,
} from '../services';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import { FONTS } from '../theme/typography';
import type { Product, StockMovementReason } from '../types/models';
import { hapticError, hapticSuccess } from '../utils/haptics';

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
    ])
      .then(([rows, cats]) => {
        if (!cancelled) {
          setProducts(rows);
          setCategories(cats);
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
        hapticSuccess();
        setStatusMessage(
          `Added +${quantity} ${product.name} · Now ${res.updatedStock} left`
        );
      } catch (err) {
        hapticError();
        Alert.alert(
          'Could Not Add Stock',
          err instanceof Error ? err.message : 'Try again.'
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
      hapticSuccess();
      const label = deltaQuantity > 0 ? `Added +${deltaQuantity}` : `Updated ${deltaQuantity}`;
      setStatusMessage(`${label} · Now ${res.updatedStock} left`);
    },
    [db, onDataMutated]
  );

  const handleCreateProduct = useCallback(
    async (input: CreateProductInput) => {
      const created = await createProduct(db, input);
      onDataMutated();
      hapticSuccess();
      setStatusMessage(
        `Added ${created.name} · ${formatPeso(created.unit_price)}`
      );
    },
    [db, onDataMutated]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topPanel}>
        <View style={styles.headerRow}>
          <Text style={styles.summaryText}>
            {products.length} {products.length === 1 ? 'item' : 'items'}
          </Text>

          <ScalePressable
            scaleTo={0.95}
            haptic="tap"
            contentStyle={styles.addProductBtn}
            onPress={() => setAddModalOpen(true)}
            accessibilityRole="button"
          >
            <Text style={styles.addProductText}>+ Add Item</Text>
          </ScalePressable>
        </View>

        <View style={styles.filterRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search items..."
            placeholderTextColor={DARK_THEME.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          <ScalePressable
            scaleTo={0.94}
            haptic="select"
            contentStyle={[
              styles.toggleBtn,
              lowStockOnly && styles.toggleBtnActive,
            ]}
            onPress={() => setLowStockOnly((v) => !v)}
          >
            <Text
              style={[
                styles.toggleText,
                lowStockOnly && styles.toggleTextActive,
              ]}
            >
              {lowStockOnly ? 'Low Only ✓' : 'Low Only'}
            </Text>
          </ScalePressable>
        </View>

        {statusMessage ? (
          <FadeSlideIn offsetY={-6} duration={160}>
            <Pressable
              style={styles.statusBanner}
              onPress={() => setStatusMessage(null)}
            >
              <Text style={styles.statusBannerText} numberOfLines={2}>
                {statusMessage}
              </Text>
              <Text style={styles.statusDismiss}>OK</Text>
            </Pressable>
          </FadeSlideIn>
        ) : null}
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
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
                        {isOut ? 'OUT' : isLow ? 'LOW' : 'OK'}
                      </Text>
                    </View>
                    <Text style={styles.categoryLabel} numberOfLines={1}>
                      {item.category}
                    </Text>
                  </View>

                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.priceText}>
                    <Text style={styles.priceStrong}>
                      {formatPeso(item.unit_price)}
                    </Text>{' '}
                    · Cost {formatPeso(item.cost_price)}
                  </Text>
                  <Text style={styles.metaText}>
                    Low at {item.low_stock_threshold}
                    {item.barcode ? ` · ${item.barcode}` : ''}
                  </Text>
                </View>

                <AnimatedPop
                  triggerKey={item.current_stock}
                  peakScale={1.14}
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
                  <Text style={styles.stockCaption}>left</Text>
                </AnimatedPop>
              </View>

              <View style={styles.actionRow}>
                <ScalePressable
                  scaleTo={0.93}
                  haptic="tap"
                  contentStyle={styles.quickRestockBtn}
                  onPress={() => {
                    handleQuickRestock(item, 1).catch((err) => {
                      console.error('Quick restock +1 error:', err);
                    });
                  }}
                >
                  <Text style={styles.quickRestockText}>+1</Text>
                </ScalePressable>
                <ScalePressable
                  scaleTo={0.93}
                  haptic="tap"
                  contentStyle={styles.quickRestockBtn}
                  onPress={() => {
                    handleQuickRestock(item, 10).catch((err) => {
                      console.error('Quick restock +10 error:', err);
                    });
                  }}
                >
                  <Text style={styles.quickRestockText}>+10</Text>
                </ScalePressable>
                <ScalePressable
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.restockCustomWrap}
                  contentStyle={styles.restockCustomBtn}
                  onPress={() => handleOpenDeltaModal(item, 'RESTOCK')}
                >
                  <Text style={styles.restockCustomText}>Restock</Text>
                </ScalePressable>
                <ScalePressable
                  scaleTo={0.93}
                  haptic="tap"
                  contentStyle={styles.adjustBtn}
                  onPress={() => handleOpenDeltaModal(item, 'ADJUSTMENT')}
                >
                  <Text style={styles.adjustBtnText}>±</Text>
                </ScalePressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {lowStockOnly ? 'No low stock items.' : 'No items found.'}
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
  summaryText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
  },
  addProductBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addProductText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FONTS.bold,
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
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textPrimary,
    minHeight: 44,
  },
  toggleBtn: {
    paddingHorizontal: 13,
    borderRadius: 12,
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
    fontFamily: FONTS.bold,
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
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.okText,
  },
  statusDismiss: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.okText,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  rowCard: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 11,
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
    paddingVertical: 2,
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
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.4,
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
    fontFamily: FONTS.medium,
    color: DARK_THEME.textSecondary,
  },
  itemName: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  priceText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textSecondary,
  },
  priceStrong: {
    fontFamily: FONTS.bold,
    color: DARK_THEME.accentBright,
  },
  metaText: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
  },
  stockBox: {
    minWidth: 70,
    borderRadius: 12,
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
    fontSize: 21,
    fontFamily: FONTS.extraBold,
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
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 7,
  },
  quickRestockBtn: {
    minWidth: 48,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  quickRestockText: {
    color: DARK_THEME.accentBright,
    fontSize: 13,
    fontFamily: FONTS.extraBold,
  },
  restockCustomWrap: {
    flex: 1,
  },
  restockCustomBtn: {
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: DARK_THEME.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  restockCustomText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  adjustBtn: {
    minWidth: 44,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustBtnText: {
    color: DARK_THEME.textPrimary,
    fontSize: 17,
    fontFamily: FONTS.bold,
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: DARK_THEME.textSecondary,
    fontSize: 14,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
});
