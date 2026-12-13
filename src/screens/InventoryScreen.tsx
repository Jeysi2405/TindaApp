import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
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
      const label =
        deltaQuantity > 0 ? `Added +${deltaQuantity}` : `Updated ${deltaQuantity}`;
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
          <View style={styles.searchInputWrap}>
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={DARK_THEME.textMuted}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Search items..."
              placeholderTextColor={DARK_THEME.textMuted}
              value={search}
              onChangeText={setSearch}
              clearButtonMode="while-editing"
            />
          </View>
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
              Low Only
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
            <View style={styles.rowCard}>
              <Pressable
                style={styles.rowHeader}
                onPress={() => handleOpenDeltaModal(item, 'RESTOCK')}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${item.current_stock} left. Tap to adjust.`}
              >
                <View style={styles.infoBlock}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={styles.categoryLabel} numberOfLines={1}>
                    {item.category}
                  </Text>
                  <Text style={styles.priceText}>
                    <Text style={styles.priceStrong}>
                      {formatPeso(item.unit_price)}
                    </Text>{' '}
                    · Cost {formatPeso(item.cost_price)}
                  </Text>
                </View>

                <View style={styles.stockColumn}>
                  <View style={styles.stockValueRow}>
                    <View
                      style={[
                        styles.statusDot,
                        isOut
                          ? styles.dotOut
                          : isLow
                            ? styles.dotLow
                            : styles.dotOk,
                      ]}
                    />
                    <AnimatedPop
                      triggerKey={item.current_stock}
                      peakScale={1.14}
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
                    </AnimatedPop>
                  </View>
                  <Text style={styles.stockCaption}>
                    {isOut ? 'out' : 'left'}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.actionRow}>
                <ScalePressable
                  scaleTo={0.95}
                  haptic="tap"
                  contentStyle={styles.secondaryBtn}
                  onPress={() => {
                    handleQuickRestock(item, 1).catch((err) => {
                      console.error('Quick restock +1 error:', err);
                    });
                  }}
                >
                  <Text style={styles.secondaryBtnText}>+1</Text>
                </ScalePressable>

                <ScalePressable
                  scaleTo={0.95}
                  haptic="tap"
                  contentStyle={styles.secondaryBtn}
                  onPress={() => {
                    handleQuickRestock(item, 10).catch((err) => {
                      console.error('Quick restock +10 error:', err);
                    });
                  }}
                >
                  <Text style={styles.secondaryBtnText}>+10</Text>
                </ScalePressable>

                <ScalePressable
                  scaleTo={0.97}
                  haptic="tap"
                  style={styles.adjustWrap}
                  contentStyle={styles.adjustBtn}
                  onPress={() => handleOpenDeltaModal(item, 'RESTOCK')}
                >
                  <Text style={styles.adjustBtnText}>Adjust</Text>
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
    backgroundColor: DARK_THEME.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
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
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
    paddingLeft: 2,
  },
  addProductBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    paddingHorizontal: 16,
    minHeight: 44,
    borderRadius: 12,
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
    alignItems: 'center',
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DARK_THEME.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DARK_THEME.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textPrimary,
  },
  toggleBtn: {
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: DARK_THEME.surface,
    justifyContent: 'center',
    minHeight: 48,
  },
  toggleBtnActive: {
    backgroundColor: DARK_THEME.warnBg,
  },
  toggleText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
  },
  toggleTextActive: {
    color: DARK_THEME.warnText,
    fontFamily: FONTS.bold,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DARK_THEME.okBg,
    borderWidth: StyleSheet.hairlineWidth,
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
    paddingHorizontal: 12,
    paddingTop: 4,
    gap: 10,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  rowCard: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 13,
    gap: 12,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoBlock: {
    flex: 1,
    gap: 3,
  },
  itemName: {
    fontSize: 14.5,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
    lineHeight: 20,
  },
  categoryLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
  },
  priceText: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textSecondary,
    marginTop: 2,
  },
  priceStrong: {
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  stockColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 52,
    paddingTop: 2,
  },
  stockValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dotOk: {
    backgroundColor: DARK_THEME.okText,
  },
  dotLow: {
    backgroundColor: DARK_THEME.warnText,
  },
  dotOut: {
    backgroundColor: DARK_THEME.dangerText,
  },
  stockNumber: {
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
  },
  stockNumberLow: {
    color: DARK_THEME.warnText,
  },
  stockNumberOut: {
    color: DARK_THEME.dangerText,
  },
  stockCaption: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textMuted,
    marginTop: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    minWidth: 58,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    color: DARK_THEME.textPrimary,
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  adjustWrap: {
    flex: 1,
  },
  adjustBtn: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  adjustBtnText: {
    color: DARK_THEME.textSecondary,
    fontSize: 13,
    fontFamily: FONTS.semiBold,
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
