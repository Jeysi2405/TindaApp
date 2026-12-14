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
  Animated,
  Easing,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AddProductModal,
  AnimatedPop,
  BarcodeScannerModal,
  FloatingToast,
  ScalePressable,
  triggerLayoutAnimation,
  useReducedMotion,
  type EditProductPayload,
  type FloatingToastData,
} from '../components';
import {
  applyStockDelta,
  createProduct,
  formatPeso,
  listCategories,
  listProducts,
  restockProduct,
  updateProductMetadata,
  type CreateProductInput,
} from '../services';
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product } from '../types/models';
import { hapticError, hapticSelect, hapticSuccess } from '../utils/haptics';

export interface InventoryScreenProps {
  refreshSignal: number;
  initialLowStockOnly?: boolean;
  onDataMutated: () => void;
}

const TRAILING_SPEC_RE =
  /^(.*?)\s+(\d+(?:\.\d+)?\s*(?:ml|l|g|kg|mg|oz|pcs|pc|pack|packs|sachet|sachets|s|tabs|caps))$/i;

function splitNameAndSpec(rawName: string): {
  title: string;
  spec: string | null;
} {
  const trimmed = rawName.trim();
  const match = TRAILING_SPEC_RE.exec(trimmed);
  if (match && match[1].trim().length > 0) {
    return {
      title: match[1].trim(),
      spec: match[2].replace(/\s+/g, ''),
    };
  }
  return { title: trimmed, spec: null };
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
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [products, setProducts] = useState<Product[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lowStockOnly, setLowStockOnly] = useState(initialLowStockOnly);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<FloatingToastData | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null
  );
  const [searchExpandAnim] = useState(() => new Animated.Value(0));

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
    const target = searchExpanded ? 1 : 0;
    if (reducedMotion) {
      searchExpandAnim.setValue(target);
      return;
    }
    Animated.timing(searchExpandAnim, {
      toValue: target,
      duration: 170,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [reducedMotion, searchExpandAnim, searchExpanded]);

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
      lowOrOut: low + out,
    };
  }, [allProducts]);

  const handleOpenAdd = useCallback(() => {
    Keyboard.dismiss();
    setEditingProduct(null);
    setSheetOpen(true);
  }, []);

  const handleOpenEdit = useCallback((product: Product) => {
    hapticSelect();
    Keyboard.dismiss();
    setEditingProduct(product);
    setSheetOpen(true);
  }, []);

  const handleOpenSearch = useCallback(() => {
    hapticSelect();
    setSearchExpanded(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  }, []);

  const handleSearchActionPress = useCallback(() => {
    hapticSelect();
    if (!searchExpanded) {
      handleOpenSearch();
      return;
    }
    if (search.length > 0) {
      setSearch('');
      searchInputRef.current?.focus();
    } else {
      Keyboard.dismiss();
      setSearchExpanded(false);
    }
  }, [handleOpenSearch, search.length, searchExpanded]);

  const handleQuickRestock = useCallback(
    async (product: Product, quantity: number) => {
      try {
        const res = await restockProduct(db, product.id, quantity);
        triggerLayoutAnimation(170);
        onDataMutated();
        hapticSuccess();
        showToast(
          `+${quantity} ${product.name} · ${res.updatedStock} left`,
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

  const handleUpdateProduct = useCallback(
    async ({ productId, metadata, stockDelta }: EditProductPayload) => {
      const updated = await updateProductMetadata(db, productId, metadata);
      if (stockDelta !== 0) {
        await applyStockDelta(db, {
          productId,
          deltaQuantity: stockDelta,
          reason: stockDelta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
        });
      }
      triggerLayoutAnimation(170);
      onDataMutated();
      hapticSuccess();
      showToast(`Saved ${updated.name}`, 'ok');
    },
    [db, onDataMutated, showToast]
  );

  const searchTranslateX = searchExpandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [24, 0],
  });

  return (
    <View style={styles.container}>
      {/* Unified Minimal Stock Header (matches POS) */}
      <View style={styles.topBar}>
        {!searchExpanded ? (
          <View style={styles.defaultBarRow}>
            <Text style={styles.headerTitle} accessibilityRole="header">
              Stock
            </Text>

            <View style={styles.headerRightCluster}>
              <Pressable
                style={({ pressed }) => [
                  styles.searchIconBtn,
                  pressed && styles.searchIconBtnPressed,
                ]}
                onPress={handleOpenSearch}
                accessibilityRole="button"
                accessibilityLabel="Search stock"
              >
                <MaterialCommunityIcons
                  name="magnify"
                  size={22}
                  color={theme.textSecondary}
                />
              </Pressable>

              <ScalePressable
                scaleTo={0.96}
                haptic="tap"
                contentStyle={styles.addPillBtn}
                onPress={handleOpenAdd}
                accessibilityRole="button"
                accessibilityLabel="Add item"
              >
                <Text style={styles.addPillText}>+ Add</Text>
              </ScalePressable>
            </View>
          </View>
        ) : (
          <>
            <Animated.View
              style={[
                styles.expandedSearchWrap,
                {
                  opacity: searchExpandAnim,
                  transform: [{ translateX: searchTranslateX }],
                },
              ]}
            >
              <View style={styles.expandedSearchField}>
                <MaterialCommunityIcons
                  name="magnify"
                  size={19}
                  color={theme.textMuted}
                />
                <TextInput
                  ref={searchInputRef}
                  style={styles.expandedSearchInput}
                  placeholder="Search item..."
                  placeholderTextColor={theme.textMuted}
                  value={search}
                  onChangeText={setSearch}
                  returnKeyType="search"
                  autoFocus
                />
                <Pressable
                  style={({ pressed }) => [
                    styles.inlineScanBtn,
                    pressed && styles.inlineScanBtnPressed,
                  ]}
                  onPress={() => {
                    hapticSelect();
                    Keyboard.dismiss();
                    setScannerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Scan barcode"
                >
                  <MaterialCommunityIcons
                    name="barcode-scan"
                    size={19}
                    color={theme.sheetAccent}
                  />
                </Pressable>
              </View>
            </Animated.View>

            <Pressable
              style={({ pressed }) => [
                styles.searchIconBtn,
                pressed && styles.searchIconBtnPressed,
              ]}
              onPress={handleSearchActionPress}
              accessibilityRole="button"
              accessibilityLabel={
                search.length > 0 ? 'Clear search' : 'Close search'
              }
            >
              <MaterialCommunityIcons
                name="close"
                size={22}
                color={theme.textPrimary}
              />
            </Pressable>
          </>
        )}
      </View>

      {/* Slim Compact Stock Summary Strip with inline tappable Low filter pill */}
      <View style={styles.summaryWrap}>
        <View style={styles.summaryStrip}>
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryCount}>
              {skuHealth.total} {skuHealth.total === 1 ? 'item' : 'items'}
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.lowFilterPill,
                lowStockOnly && styles.lowFilterPillActive,
                pressed && styles.lowFilterPillPressed,
              ]}
              onPress={() => {
                hapticSelect();
                triggerLayoutAnimation(170);
                setLowStockOnly((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: lowStockOnly }}
              accessibilityLabel={`Filter low stock, ${skuHealth.lowOrOut} items`}
            >
              <View
                style={[
                  styles.legendDot,
                  lowStockOnly ? styles.dotLowActive : styles.dotLow,
                ]}
              />
              <Text
                style={[
                  styles.lowFilterText,
                  lowStockOnly && styles.lowFilterTextActive,
                ]}
              >
                Low ({skuHealth.lowOrOut})
              </Text>
            </Pressable>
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
      </View>

      {/* Compact Product Rows (tap row directly to Edit Item) */}
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <RowDivider styles={styles} />}
        renderItem={({ item, index }) => {
          const isOut = item.current_stock <= 0;
          const isLow =
            !isOut && item.current_stock <= item.low_stock_threshold;
          const isFirst = index === 0;
          const isLast = index === products.length - 1;
          const { title, spec } = splitNameAndSpec(item.name);

          return (
            <Pressable
              style={({ pressed }) => [
                styles.groupRow,
                isFirst && styles.groupRowFirst,
                isLast && styles.groupRowLast,
                pressed && styles.groupRowPressed,
              ]}
              onPress={() => handleOpenEdit(item)}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${item.name}, ${item.current_stock} left`}
            >
              <View style={styles.rowLeft}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.metaSub} numberOfLines={1}>
                  {spec ? `${item.category} · ${spec}` : item.category}
                </Text>
                <Text style={styles.priceText} numberOfLines={1}>
                  <Text style={styles.priceStrong}>
                    {formatPeso(item.unit_price)}
                  </Text>{' '}
                  · Cost {formatPeso(item.cost_price)}
                </Text>
              </View>

              <View style={styles.rowRight}>
                <View style={styles.stockInline}>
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
                    peakScale={1.12}
                  >
                    <Text
                      style={[
                        styles.stockText,
                        isOut
                          ? styles.stockTextOut
                          : isLow
                            ? styles.stockTextLow
                            : styles.stockTextOk,
                      ]}
                    >
                      {item.current_stock} left
                    </Text>
                  </AnimatedPop>
                </View>

                <View style={styles.quickRow}>
                  <ScalePressable
                    scaleTo={0.96}
                    haptic="tap"
                    contentStyle={styles.quickPill}
                    onPress={() => {
                      handleQuickRestock(item, 1).catch((err) => {
                        console.error('Quick restock +1 error:', err);
                      });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add 1 to ${item.name}`}
                  >
                    <Text style={styles.quickPillText}>+1</Text>
                  </ScalePressable>

                  <ScalePressable
                    scaleTo={0.96}
                    haptic="tap"
                    contentStyle={styles.quickPill}
                    onPress={() => {
                      handleQuickRestock(item, 10).catch((err) => {
                        console.error('Quick restock +10 error:', err);
                      });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add 10 to ${item.name}`}
                  >
                    <Text style={styles.quickPillText}>+10</Text>
                  </ScalePressable>
                </View>
              </View>
            </Pressable>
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

      <AddProductModal
        visible={sheetOpen}
        existingCategories={categories}
        editingProduct={editingProduct}
        onClose={() => {
          setSheetOpen(false);
          setEditingProduct(null);
        }}
        onCreateProduct={handleCreateProduct}
        onUpdateProduct={handleUpdateProduct}
      />

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Barcode"
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={(code) => {
          setScannerOpen(false);
          setSearchExpanded(true);
          setSearch(code);
        }}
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
    topBar: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 16,
      paddingRight: 12,
      gap: 4,
      backgroundColor: theme.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    defaultBarRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    headerTitle: {
      fontSize: 21,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
      letterSpacing: -0.4,
    },
    headerRightCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    searchIconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    searchIconBtnPressed: {
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
    },
    addPillBtn: {
      backgroundColor: theme.sheetAccent,
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addPillText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontFamily: FONTS.bold,
    },
    expandedSearchWrap: {
      flex: 1,
    },
    expandedSearchField: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 40,
      borderRadius: 20,
      paddingLeft: 13,
      paddingRight: 4,
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
    },
    expandedSearchInput: {
      flex: 1,
      paddingVertical: 8,
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    inlineScanBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inlineScanBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    summaryWrap: {
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
    },
    summaryStrip: {
      backgroundColor: theme.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 8,
    },
    summaryTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    summaryCount: {
      fontSize: 15,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    lowFilterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 30,
      paddingHorizontal: 10,
      borderRadius: 999,
      backgroundColor: theme.isDark ? '#1A1A1A' : '#F1F5F9',
    },
    lowFilterPillActive: {
      backgroundColor: theme.warnBg,
    },
    lowFilterPillPressed: {
      opacity: 0.78,
    },
    lowFilterText: {
      fontSize: 12,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    lowFilterTextActive: {
      color: theme.warnText,
      fontFamily: FONTS.bold,
    },
    healthBarTrack: {
      flexDirection: 'row',
      height: 6,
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
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    legendText: {
      fontSize: 11.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    dotOk: {
      backgroundColor: theme.okSolid,
    },
    dotLow: {
      backgroundColor: theme.warnSolid,
    },
    dotLowActive: {
      backgroundColor: theme.warnText,
    },
    dotOut: {
      backgroundColor: theme.dangerSolid,
    },
    listContent: {
      paddingHorizontal: 14,
      paddingTop: 2,
      paddingBottom: FLOATING_TAB_CLEARANCE + 8,
    },
    groupRow: {
      backgroundColor: theme.surface,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 14,
      paddingVertical: 11,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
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
    groupRowPressed: {
      backgroundColor: theme.surfaceElevated,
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
    rowLeft: {
      flex: 1,
      gap: 2,
      minWidth: 0,
    },
    itemName: {
      fontSize: 14.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
      lineHeight: 19,
    },
    metaSub: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
    },
    priceText: {
      fontSize: 12.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
    priceStrong: {
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
    },
    rowRight: {
      alignItems: 'flex-end',
      justifyContent: 'center',
      gap: 6,
      flexShrink: 0,
    },
    stockInline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    stockText: {
      fontSize: 12.5,
      fontFamily: FONTS.bold,
      fontVariant: ['tabular-nums'],
    },
    stockTextOk: {
      color: theme.textPrimary,
    },
    stockTextLow: {
      color: theme.warnText,
    },
    stockTextOut: {
      color: theme.dangerText,
    },
    quickRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    quickPill: {
      minWidth: 44,
      minHeight: 34,
      paddingHorizontal: 10,
      borderRadius: 9,
      backgroundColor: theme.isDark ? '#1D1D1D' : '#F1F5F9',
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickPillText: {
      fontSize: 12.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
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
