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
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AnimatedCurrency,
  AnimatedPop,
  BarcodeScannerModal,
  CartCheckoutModal,
  DOCK_TOP_EDGE,
  FloatingToast,
  LegalModal,
  OfficialReceiptModal,
  ProductCard,
  ScalePressable,
  SpotlightTarget,
  triggerLayoutAnimation,
  useReducedMotion,
  type FloatingToastData,
  type OfficialReceiptData,
  type PaymentMethod,
} from '../components';
import {
  formatPeso,
  getProductByBarcode,
  listCategories,
  listProducts,
  recordSale,
  roundCurrency,
} from '../services';
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { CartItem, Product } from '../types/models';
import { hapticError, hapticSelect, hapticSuccess } from '../utils/haptics';
import { useDebouncedValue } from '../utils/useDebouncedValue';

export interface PosScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
  onGoToAddItem?: () => void;
}

const ALL_ITEMS_LABEL = 'All';
const POS_GRID_ROW_STRIDE = 146; // 136dp card height + 10dp row gap
const TOP_INSET =
  Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) : 44;

function CategoryDropdownMenu({
  visible,
  categories,
  selectedCategory,
  onSelect,
  onClose,
}: {
  visible: boolean;
  categories: readonly string[];
  selectedCategory: string;
  onSelect: (category: string) => void;
  onClose: () => void;
}) {
  if (!visible) return null;
  return (
    <CategoryDropdownMenuInner
      categories={categories}
      selectedCategory={selectedCategory}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function CategoryDropdownMenuInner({
  categories,
  selectedCategory,
  onSelect,
  onClose,
}: {
  categories: readonly string[];
  selectedCategory: string;
  onSelect: (category: string) => void;
  onClose: () => void;
}) {
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [anim] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));

  useEffect(() => {
    if (reducedMotion) {
      anim.setValue(1);
      return;
    }
    Animated.timing(anim, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, reducedMotion]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 0],
  });

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.dropdownBackdrop}
        onPress={onClose}
        accessibilityLabel="Close category menu"
      >
        <Animated.View
          style={[
            styles.dropdownCard,
            { opacity: anim, transform: [{ translateY }] },
          ]}
        >
          <ScrollView
            style={styles.dropdownScroll}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {categories.map((cat, idx) => {
              const active = cat === selectedCategory;
              return (
                <View key={cat}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.dropdownRow,
                      pressed && styles.dropdownRowPressed,
                    ]}
                    onPress={() => {
                      hapticSelect();
                      onSelect(cat);
                      onClose();
                    }}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.dropdownRowText,
                        active && styles.dropdownRowTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {cat}
                    </Text>
                    {active ? (
                      <MaterialCommunityIcons
                        name="check"
                        size={18}
                        color={theme.sheetAccent}
                      />
                    ) : null}
                  </Pressable>
                  {idx < categories.length - 1 ? (
                    <View style={styles.dropdownDivider} />
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export function PosScreen({
  refreshSignal,
  onDataMutated,
  onGoToAddItem,
}: PosScreenProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<string>(ALL_ITEMS_LABEL);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 130);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<OfficialReceiptData | null>(
    null
  );
  const [toast, setToast] = useState<FloatingToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null
  );
  const saleInFlightRef = useRef(false);

  const [cartDockAnim] = useState(() => new Animated.Value(0));
  const [searchExpandAnim] = useState(() => new Animated.Value(0));

  const showToast = useCallback(
    (text: string, tone: 'ok' | 'warn' = 'ok', durationMs = 2800) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, durationMs);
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
    const categoryQuery =
      selectedCategory === ALL_ITEMS_LABEL ? 'All' : selectedCategory;
    Promise.all([
      listProducts(db, {
        search: debouncedSearch,
        category: categoryQuery,
      }),
      listCategories(db),
    ])
      .then(([fetchedProducts, fetchedCategories]) => {
        if (!cancelled) {
          setProducts(fetchedProducts);
          setCategories(fetchedCategories);
        }
      })
      .catch((err) => {
        console.error('Failed to load POS catalog:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, debouncedSearch, selectedCategory, refreshSignal]);

  const [allProductsMap, setAllProductsMap] = useState<Record<string, Product>>(
    {}
  );

  useEffect(() => {
    let cancelled = false;
    listProducts(db)
      .then((all) => {
        if (!cancelled) {
          const map: Record<string, Product> = {};
          for (const p of all) {
            map[p.id] = p;
          }
          setAllProductsMap(map);
        }
      })
      .catch((err) => {
        console.error('Failed to refresh product map:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  const handleOpenSearch = useCallback(() => {
    hapticSelect();
    setCategoryMenuOpen(false);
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

  const handleAddToCart = useCallback(
    (product: Product) => {
      setCart((prev) => {
        const currentQty = prev[product.id] ?? 0;
        if (currentQty >= product.current_stock) {
          hapticError();
          showToast(
            `Only ${product.current_stock} left for ${product.name}.`,
            'warn'
          );
          return prev;
        }
        return {
          ...prev,
          [product.id]: currentQty + 1,
        };
      });
    },
    [showToast]
  );

  const handleUpdateCartQuantity = useCallback(
    (productId: string, delta: number) => {
      setCart((prev) => {
        const current = prev[productId] ?? 0;
        const next = current + delta;
        const product = allProductsMap[productId];
        if (next <= 0) {
          const copy = { ...prev };
          delete copy[productId];
          return copy;
        }
        if (product && next > product.current_stock) {
          hapticError();
          return prev;
        }
        return {
          ...prev,
          [productId]: next,
        };
      });
    },
    [allProductsMap]
  );

  const handleRemoveCartItem = useCallback((productId: string) => {
    setCart((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
  }, []);

  const handleBarcodeDetected = useCallback(
    async (barcode: string) => {
      setScannerOpen(false);
      try {
        const matched = await getProductByBarcode(db, barcode);
        if (!matched) {
          hapticError();
          setSearchExpanded(true);
          setSearch(barcode);
          showToast('Item not found.', 'warn');
          return;
        }

        if (matched.current_stock <= 0) {
          hapticError();
          showToast(`${matched.name} is out of stock.`, 'warn');
          return;
        }

        hapticSuccess();
        handleAddToCart(matched);
        showToast(
          `Added ${matched.name} (${formatPeso(matched.unit_price)})`,
          'ok'
        );
      } catch (err) {
        console.error('Barcode lookup failed:', err);
        hapticError();
        showToast('Could not scan code.', 'warn');
      }
    },
    [db, handleAddToCart, showToast]
  );

  const cartItems: CartItem[] = useMemo(() => {
    const list: CartItem[] = [];
    for (const [productId, quantity] of Object.entries(cart)) {
      const product = allProductsMap[productId];
      if (product && quantity > 0) {
        list.push({ product, quantity });
      }
    }
    return list;
  }, [cart, allProductsMap]);

  const cartStats = useMemo(() => {
    let count = 0;
    let total = 0;
    for (const item of cartItems) {
      count += item.quantity;
      total = roundCurrency(total + item.product.unit_price * item.quantity);
    }
    return { count, total };
  }, [cartItems]);

  const hasCartItems = cartStats.count > 0;
  useEffect(() => {
    const target = hasCartItems ? 1 : 0;
    if (reducedMotion) {
      cartDockAnim.setValue(target);
      return;
    }
    Animated.timing(cartDockAnim, {
      toValue: target,
      duration: hasCartItems ? 200 : 150,
      easing: hasCartItems
        ? Easing.out(Easing.cubic)
        : Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [cartDockAnim, hasCartItems, reducedMotion]);

  const handleCompleteSale = useCallback(
    async (cashReceived: number, paymentMethod: PaymentMethod) => {
      if (saleInFlightRef.current) return;
      saleInFlightRef.current = true;
      try {
        const snapshotItems = cartItems.map((item) => ({
          productId: item.product.id,
          productName: item.product.name,
          quantity: item.quantity,
          unitPrice: item.product.unit_price,
        }));

        const result = await recordSale(db, {
          items: cartItems.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
          })),
          cashReceived,
        });

        setCart({});
        setCheckoutOpen(false);
        onDataMutated();
        hapticSuccess();
        setReceiptData({
          sale: result.sale,
          items: snapshotItems,
          paymentMethod,
        });
      } finally {
        saleInFlightRef.current = false;
      }
    },
    [db, cartItems, onDataMutated]
  );

  const dropdownCategories = useMemo(
    () => [ALL_ITEMS_LABEL, ...categories],
    [categories]
  );

  const isFilteredCategory = selectedCategory !== ALL_ITEMS_LABEL;

  const keyExtractor = useCallback((item: Product) => item.id, []);

  const getGridItemLayout = useCallback(
    (_data: ArrayLike<Product> | null | undefined, index: number) => {
      const rowIndex = Math.floor(index / 2);
      return {
        length: POS_GRID_ROW_STRIDE,
        offset: POS_GRID_ROW_STRIDE * rowIndex,
        index,
      };
    },
    []
  );

  const renderProductItem = useCallback(
    ({ item, index }: { item: Product; index: number }) =>
      index === 0 ? (
        <SpotlightTarget id="pos-first-card" style={styles.gridFirstSlot}>
          <ProductCard
            product={item}
            cartQuantity={cart[item.id] ?? 0}
            onPress={handleAddToCart}
          />
        </SpotlightTarget>
      ) : (
        <ProductCard
          product={item}
          cartQuantity={cart[item.id] ?? 0}
          onPress={handleAddToCart}
        />
      ),
    [cart, handleAddToCart, styles.gridFirstSlot]
  );

  const searchBarTranslateX = searchExpandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [24, 0],
  });

  return (
    <View style={styles.container}>
      {/* Minimal POS Upper Bar: Default (POS + Category dropdown + Search) <-> Expanded Search + QR + X */}
      <View style={styles.topBar}>
        {!searchExpanded ? (
          <View style={styles.defaultBarRow}>
            <Text style={styles.headerTitle} accessibilityRole="header">
              POS
            </Text>

            <View style={styles.headerRightCluster}>
              <SpotlightTarget id="pos-category">
                <Pressable
                  style={({ pressed }) => [
                    styles.categoryTrigger,
                    isFilteredCategory && styles.categoryTriggerActive,
                    pressed && styles.categoryTriggerPressed,
                  ]}
                  onPress={() => {
                    hapticSelect();
                    setCategoryMenuOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter category, currently ${selectedCategory}`}
                >
                  <Text
                    style={[
                      styles.categoryTriggerText,
                      isFilteredCategory && styles.categoryTriggerTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {selectedCategory}
                  </Text>
                  <MaterialCommunityIcons
                    name={categoryMenuOpen ? 'chevron-up' : 'chevron-down'}
                    size={17}
                    color={
                      isFilteredCategory
                        ? theme.sheetAccent
                        : theme.textSecondary
                    }
                  />
                </Pressable>
              </SpotlightTarget>
            </View>
          </View>
        ) : (
          <Animated.View
            style={[
              styles.expandedSearchWrap,
              {
                opacity: searchExpandAnim,
                transform: [{ translateX: searchBarTranslateX }],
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
                  styles.inlineQrBtn,
                  pressed && styles.inlineQrBtnPressed,
                ]}
                onPress={() => {
                  hapticSelect();
                  Keyboard.dismiss();
                  setScannerOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Scan barcode or QR"
              >
                <MaterialCommunityIcons
                  name="qrcode-scan"
                  size={19}
                  color={theme.sheetAccent}
                />
              </Pressable>
            </View>
          </Animated.View>
        )}

        {/* Single far-right 48dp button: morphs cleanly from Search -> Clear/Close (X) */}
        <SpotlightTarget id="pos-search">
          <Pressable
            style={({ pressed }) => [
              styles.farRightIconBtn,
              pressed && styles.farRightIconBtnPressed,
            ]}
            onPress={handleSearchActionPress}
            accessibilityRole="button"
            accessibilityLabel={
              !searchExpanded
                ? 'Search items'
                : search.length > 0
                  ? 'Clear search'
                  : 'Close search'
            }
          >
            <MaterialCommunityIcons
              name={searchExpanded ? 'close' : 'magnify'}
              size={22}
              color={searchExpanded ? theme.textPrimary : theme.textSecondary}
            />
          </Pressable>
        </SpotlightTarget>
      </View>

      {/* 2-Column Direct Tap-to-Add Product Grid */}
      <FlatList
        data={products}
        keyExtractor={keyExtractor}
        numColumns={2}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        updateCellsBatchingPeriod={30}
        getItemLayout={getGridItemLayout}
        contentContainerStyle={[
          styles.gridContent,
          cartStats.count > 0 && styles.gridContentWithCart,
        ]}
        columnWrapperStyle={styles.gridRow}
        renderItem={renderProductItem}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {Object.keys(allProductsMap).length === 0
                ? 'No items yet.'
                : 'No items found.'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {Object.keys(allProductsMap).length === 0
                ? 'Add your first item to start selling.'
                : search.length > 0
                  ? 'Try another search word.'
                  : 'Try another category.'}
            </Text>
            {Object.keys(allProductsMap).length === 0 && onGoToAddItem ? (
              <>
                <SpotlightTarget
                  id="pos-empty-add"
                  style={styles.emptyCtaWrap}
                >
                  <ScalePressable
                    scaleTo={0.96}
                    haptic="tap"
                    contentStyle={styles.emptyCtaBtn}
                    onPress={onGoToAddItem}
                    accessibilityRole="button"
                    accessibilityLabel="Add Item"
                  >
                    <Text style={styles.emptyCtaText}>+ Add Item</Text>
                  </ScalePressable>
                </SpotlightTarget>
                <Pressable
                  style={styles.welcomeLegalBtn}
                  onPress={() => {
                    hapticSelect();
                    setLegalOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Terms and Privacy Policy"
                >
                  <Text style={styles.welcomeLegalText}>
                    By using TindaPOS, you agree to our{' '}
                    <Text style={styles.welcomeLegalLink}>
                      Terms & Privacy Policy
                    </Text>
                    .
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        }
      />

      {/* Sticky Bottom Cart Summary Bar anchored 12dp above the floating dock */}
      <Animated.View
        pointerEvents={hasCartItems ? 'box-none' : 'none'}
        style={[
          styles.cartDockWrap,
          {
            opacity: cartDockAnim,
            transform: [
              {
                translateY: cartDockAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [28, 0],
                }),
              },
              {
                scale: cartDockAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.96, 1],
                }),
              },
            ],
          },
        ]}
      >
        {hasCartItems ? (
          <SpotlightTarget id="pos-cart-bar">
            <Pressable
              style={styles.cartDock}
              onPress={() => {
                hapticSelect();
                setCheckoutOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Open cart with ${cartStats.count} items, total ${formatPeso(cartStats.total)}`}
            >
              <View style={styles.cartDockLeft}>
                <AnimatedPop
                  triggerKey={cartStats.count}
                  peakScale={1.16}
                  style={styles.countBadge}
                >
                  <Text style={styles.countBadgeText}>{cartStats.count}</Text>
                </AnimatedPop>
                <View style={styles.cartDockMeta}>
                  <Text style={styles.cartDockLabel} numberOfLines={1}>
                    Cart · {cartStats.count}{' '}
                    {cartStats.count === 1 ? 'item' : 'items'}
                  </Text>
                  <AnimatedCurrency
                    value={cartStats.total}
                    prefix="Total "
                    style={styles.cartDockSubtotal}
                    numberOfLines={1}
                  />
                </View>
              </View>

              <AnimatedPop triggerKey={cartStats.total} peakScale={1.04}>
                <ScalePressable
                  scaleTo={0.97}
                  haptic="medium"
                  contentStyle={styles.payBtn}
                  onPress={() => setCheckoutOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${formatPeso(cartStats.total)}`}
                >
                  <AnimatedCurrency
                    value={cartStats.total}
                    prefix="Pay "
                    style={styles.payBtnText}
                    numberOfLines={1}
                  />
                </ScalePressable>
              </AnimatedPop>
            </Pressable>
          </SpotlightTarget>
        ) : null}
      </Animated.View>

      <FloatingToast
        toast={toast}
        onDismiss={() => setToast(null)}
        extraBottomOffset={hasCartItems ? 74 : 0}
      />

      <CategoryDropdownMenu
        visible={categoryMenuOpen}
        categories={dropdownCategories}
        selectedCategory={selectedCategory}
        onSelect={(cat) => {
          triggerLayoutAnimation(160);
          setSelectedCategory(cat);
        }}
        onClose={() => setCategoryMenuOpen(false)}
      />

      <CartCheckoutModal
        visible={checkoutOpen}
        items={cartItems}
        onClose={() => setCheckoutOpen(false)}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => {
          setCart({});
          setCheckoutOpen(false);
        }}
        onCompleteSale={handleCompleteSale}
      />

      <OfficialReceiptModal
        visible={receiptData !== null}
        receipt={receiptData}
        onNewOrder={() => setReceiptData(null)}
      />

      <LegalModal
        visible={legalOpen}
        initialTab="terms"
        onClose={() => setLegalOpen(false)}
      />

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Barcode"
        onClose={() => setScannerOpen(false)}
        onBarcodeDetected={(code) => {
          handleBarcodeDetected(code).catch((err) => {
            console.error('Barcode handling error:', err);
          });
        }}
      />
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
      paddingRight: 6,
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
      gap: 10,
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
      flexShrink: 1,
    },
    categoryTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      maxWidth: 168,
      paddingLeft: 12,
      paddingRight: 8,
      borderRadius: 18,
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
    },
    categoryTriggerActive: {
      backgroundColor: theme.accentTranslucent,
    },
    categoryTriggerPressed: {
      opacity: 0.78,
    },
    categoryTriggerText: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
      flexShrink: 1,
    },
    categoryTriggerTextActive: {
      color: theme.sheetAccent,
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
    inlineQrBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inlineQrBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    farRightIconBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    farRightIconBtnPressed: {
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
    },
    gridFirstSlot: {
      flex: 1,
    },
    dropdownBackdrop: {
      flex: 1,
      backgroundColor: theme.isDark
        ? 'rgba(0, 0, 0, 0.35)'
        : 'rgba(15, 23, 42, 0.16)',
    },
    dropdownCard: {
      position: 'absolute',
      top: TOP_INSET + 56,
      right: 16,
      minWidth: 210,
      maxWidth: 260,
      maxHeight: 340,
      backgroundColor: theme.sheetSurface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.sheetBorder,
      overflow: 'hidden',
      elevation: theme.isDark ? 14 : 8,
      shadowColor: theme.isDark ? '#000000' : '#0F172A',
      shadowOpacity: theme.isDark ? 0.5 : 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
    },
    dropdownScroll: {
      flexGrow: 0,
    },
    dropdownRow: {
      minHeight: 48,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    dropdownRowPressed: {
      backgroundColor: theme.sheetInputBg,
    },
    dropdownRowText: {
      flex: 1,
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    dropdownRowTextActive: {
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
    },
    dropdownDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.sheetDivider,
      marginHorizontal: 14,
    },
    gridContent: {
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: FLOATING_TAB_CLEARANCE,
      gap: 10,
    },
    gridContentWithCart: {
      paddingBottom: FLOATING_TAB_CLEARANCE + 82,
    },
    gridRow: {
      gap: 10,
    },
    emptyBox: {
      paddingVertical: 56,
      alignItems: 'center',
      gap: 6,
    },
    emptyTitle: {
      fontSize: 15,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    emptySubtitle: {
      fontSize: 13,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      textAlign: 'center',
    },
    emptyCtaWrap: {
      marginTop: 10,
    },
    emptyCtaBtn: {
      backgroundColor: theme.sheetAccent,
      minHeight: 44,
      paddingHorizontal: 22,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyCtaText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontFamily: FONTS.bold,
    },
    welcomeLegalBtn: {
      marginTop: 18,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
    welcomeLegalText: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
      textAlign: 'center',
      lineHeight: 17,
    },
    welcomeLegalLink: {
      fontFamily: FONTS.semiBold,
      color: theme.sheetAccent,
    },
    cartDockWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: DOCK_TOP_EDGE + 12,
    },
    cartDock: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      backgroundColor: theme.surface,
      borderRadius: 16,
      paddingVertical: 8,
      paddingLeft: 12,
      paddingRight: 8,
      borderWidth: 1,
      borderColor: theme.border,
      elevation: 10,
      shadowColor: theme.shadow,
      shadowOpacity: theme.isDark ? 0.55 : 0.14,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
    },
    cartDockLeft: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minWidth: 0,
    },
    countBadge: {
      minWidth: 30,
      height: 30,
      borderRadius: 10,
      backgroundColor: theme.accentTranslucent,
      borderWidth: 1,
      borderColor: theme.accentBorder,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    countBadgeText: {
      fontSize: 13,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
    },
    cartDockMeta: {
      flex: 1,
      gap: 1,
    },
    cartDockLabel: {
      fontSize: 12,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    cartDockSubtotal: {
      fontSize: 11,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    payBtn: {
      backgroundColor: theme.sheetAccent,
      minHeight: 46,
      paddingHorizontal: 16,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    payBtnText: {
      color: '#FFFFFF',
      fontSize: 14,
      fontFamily: FONTS.extraBold,
    },
  });
}
