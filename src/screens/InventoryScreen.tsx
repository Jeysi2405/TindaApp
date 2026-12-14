import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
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
  FloatingToast,
  ScalePressable,
  StockDeltaModal,
  triggerLayoutAnimation,
  type FloatingToastData,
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
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product, StockMovementReason } from '../types/models';
import { hapticError, hapticSuccess } from '../utils/haptics';

export interface InventoryScreenProps {
  refreshSignal: number;
  initialLowStockOnly?: boolean;
  onDataMutated: () => void;
}

function RowDivider({
  styles,
}: {
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.dividerWrap}>
      <View style={styles.divider} />
    </View>
  );
}

export function InventoryScreen({
  refreshSignal,
  initialLowStockOnly = false,
  onDataMutated,
}: InventoryScreenProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [products, setProducts] = useState<Product[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(initialLowStockOnly);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [modalReason, setModalReason] =
    useState<Exclude<StockMovementReason, 'SALE'>>('RESTOCK');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [toast, setToast] = useState<FloatingToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, tone: 'ok' | 'error' = 'ok') => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listProducts(db, { search, lowStockOnly }),
      listProducts(db),
      listCategories(db),
    ])
      .then(([filteredRows, everyProduct, cats]) => {
        if (!cancelled) {
          setProducts(filteredRows);
          setAllProducts(everyProduct);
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

  const skuHealth = useMemo(() => {
    let healthy = 0;
    let low = 0;
    let out = 0;
    for (const p of allProducts) {
      if (p.current_stock <= 0) {
        out += 1;
      } else if (p.current_stock <= p.low_stock_threshold) {
        low += 1;
      } else {
        healthy += 1;
      }
    }
    return {
      total: allProducts.length,
      healthy,
      low,
      out,
    };
  }, [allProducts]);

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
        triggerLayoutAnimation(170);
        onDataMutated();
        hapticSuccess();
        showToast(
          `Added +${quantity} ${product.name} · Now ${res.updatedStock} left`,
          'ok'
        );
      } catch (err) {
        hapticError();
        showToast(
          err instanceof Error ? err.message : 'Could not add stock.',
          'error'
        );
      }
    },
    [db, onDataMutated, showToast]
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
      triggerLayoutAnimation(170);
      onDataMutated();
      hapticSuccess();
      const label =
        deltaQuantity > 0 ? `Added +${deltaQuantity}` : `Updated ${deltaQuantity}`;
      showToast(`${label} · Now ${res.updatedStock} left`, 'ok');
    },
    [db, onDataMutated, showToast]
  );

  const handleCreateProduct = useCallback(
    async (input: CreateProductInput) => {
      const created = await createProduct(db, input);
      triggerLayoutAnimation(180);
      onDataMutated();
      hapticSuccess();
      showToast(`Added ${created.name} · ${formatPeso(created.unit_price)}`, 'ok');
    },
    [db, onDataMutated, showToast]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topPanel}>
        {/* Clean Stock summary card */}
        <View style={styles.healthCard}>
          <View style={styles.healthHeader}>
            <View>
              <Text style={styles.healthEyebrow}>STOCK</Text>
              <Text style={styles.healthCount}>
                {skuHealth.total} {skuHealth.total === 1 ? 'item' : 'items'}
              </Text>
            </View>

            <ScalePressable
              scaleTo={0.96}
              haptic="tap"
              contentStyle={styles.addProductBtn}
              onPress={() => setAddModalOpen(true)}
              accessibilityRole="button"
            >
              <Text style={styles.addProductText}>+ Add</Text>
            </ScalePressable>
          </View>

          <View style={styles.healthBarTrack}>
            {skuHealth.healthy > 0 ? (
              <View
                style={[
                  styles.healthSegment,
                  styles.segmentHealthy,
                  { flex: skuHealth.healthy },
                ]}
              />
            ) : null}
            {skuHealth.low > 0 ? (
              <View
                style={[
                  styles.healthSegment,
                  styles.segmentLow,
                  { flex: skuHealth.low },
                ]}
              />
            ) : null}
            {skuHealth.out > 0 ? (
              <View
                style={[
                  styles.healthSegment,
                  styles.segmentOut,
                  { flex: skuHealth.out },
                ]}
              />
            ) : null}
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.dotOk]} />
              <Text style={styles.legendText}>{skuHealth.healthy} OK</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.dotLow]} />
              <Text style={styles.legendText}>{skuHealth.low} Low</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.dotOut]} />
              <Text style={styles.legendText}>{skuHealth.out} Out</Text>
            </View>
          </View>
        </View>

        <View style={styles.filterRow}>
          <View style={styles.searchInputWrap}>
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={theme.textMuted}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Search..."
              placeholderTextColor={theme.textMuted}
              value={search}
              onChangeText={setSearch}
              clearButtonMode="while-editing"
            />
          </View>
          <ScalePressable
            scaleTo={0.96}
            haptic="select"
            contentStyle={[
              styles.toggleBtn,
              lowStockOnly && styles.toggleBtnActive,
            ]}
            onPress={() => {
              triggerLayoutAnimation(170);
              setLowStockOnly((v) => !v);
            }}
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
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <RowDivider styles={styles} />}
        renderItem={({ item, index }) => {
          const isOut = item.current_stock <= 0;
          const isLow =
            !isOut && item.current_stock <= item.low_stock_threshold;
          const isFirst = index === 0;
          const isLast = index === products.length - 1;

          return (
            <View
              style={[
                styles.groupRow,
                isFirst && styles.groupRowFirst,
                isLast && styles.groupRowLast,
              ]}
            >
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
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.actionBtnWrap}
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
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.actionBtnWrap}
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
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.actionBtnWrap}
                  contentStyle={styles.adjustBtn}
                  onPress={() => handleOpenDeltaModal(item, 'RESTOCK')}
                >
                  <Text style={styles.adjustBtnText}>Edit</Text>
                </ScalePressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {lowStockOnly ? 'No low stock.' : 'No items found.'}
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

      <FloatingToast toast={toast} onDismiss={() => setToast(null)} />
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  topPanel: {
    backgroundColor: theme.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  healthCard: {
    backgroundColor: theme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 13,
    gap: 10,
  },
  healthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  healthEyebrow: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: theme.textMuted,
    letterSpacing: 0.7,
  },
  healthCount: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: theme.textPrimary,
    marginTop: 1,
  },
  addProductBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 15,
    minHeight: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addProductText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  healthBarTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 999,
    backgroundColor: theme.surfaceSubtle,
    overflow: 'hidden',
    gap: 2,
  },
  healthSegment: {
    height: '100%',
    borderRadius: 999,
  },
  segmentHealthy: {
    backgroundColor: theme.okSolid,
  },
  segmentLow: {
    backgroundColor: theme.warnSolid,
  },
  segmentOut: {
    backgroundColor: theme.dangerSolid,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  legendText: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: theme.textSecondary,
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
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: theme.textPrimary,
  },
  toggleBtn: {
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    justifyContent: 'center',
    minHeight: 48,
  },
  toggleBtnActive: {
    backgroundColor: theme.warnBg,
    borderColor: theme.warnBorder,
  },
  toggleText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: theme.textSecondary,
  },
  toggleTextActive: {
    color: theme.warnText,
    fontFamily: FONTS.bold,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.okBg,
    borderWidth: 1,
    borderColor: theme.okBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: theme.okText,
  },
  statusDismiss: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: theme.okText,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: FLOATING_TAB_CLEARANCE + 12,
  },
  groupRow: {
    backgroundColor: theme.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 11,
  },
  groupRowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  groupRowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  dividerWrap: {
    backgroundColor: theme.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: theme.border,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.border,
    marginLeft: 14,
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
    color: theme.textPrimary,
    lineHeight: 20,
  },
  categoryLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: theme.textMuted,
  },
  priceText: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    marginTop: 2,
  },
  priceStrong: {
    fontFamily: FONTS.bold,
    color: theme.accentBright,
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
    backgroundColor: theme.okSolid,
  },
  dotLow: {
    backgroundColor: theme.warnSolid,
  },
  dotOut: {
    backgroundColor: theme.dangerSolid,
  },
  stockNumber: {
    fontSize: 20,
    fontFamily: FONTS.extraBold,
    color: theme.textPrimary,
  },
  stockNumberLow: {
    color: theme.warnText,
  },
  stockNumberOut: {
    color: theme.dangerText,
  },
  stockCaption: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: theme.textMuted,
    marginTop: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtnWrap: {
    flex: 1,
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 11,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    color: theme.textPrimary,
    fontSize: 13.5,
    fontFamily: FONTS.bold,
  },
  adjustBtn: {
    minHeight: 48,
    borderRadius: 11,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  adjustBtnText: {
    color: theme.textSecondary,
    fontSize: 13.5,
    fontFamily: FONTS.semiBold,
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.textSecondary,
    fontSize: 14,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
  });
}
