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
  Pressable,
  ScrollView,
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
  OfficialReceiptModal,
  ProductCard,
  ScalePressable,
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

export interface PosScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

const ALL_ITEMS_LABEL = 'All';

export function PosScreen({ refreshSignal, onDataMutated }: PosScreenProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<string>(ALL_ITEMS_LABEL);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<OfficialReceiptData | null>(
    null
  );
  const [toast, setToast] = useState<FloatingToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saleInFlightRef = useRef(false);

  const [cartDockAnim] = useState(() => new Animated.Value(0));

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
    let cancelled = false;
    const categoryQuery =
      selectedCategory === ALL_ITEMS_LABEL ? 'All' : selectedCategory;
    Promise.all([
      listProducts(db, {
        search,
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
  }, [db, search, selectedCategory, refreshSignal]);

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

  return (
    <View style={styles.container}>
      {/* Borderless soft-filled search bar + compact category chips */}
      <View style={styles.controls}>
        <View style={styles.searchBar}>
          <MaterialCommunityIcons
            name="magnify"
            size={20}
            color={theme.textMuted}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Search item..."
            placeholderTextColor={theme.textMuted}
            value={search}
            onChangeText={(text) => {
              setSearch(text);
            }}
            clearButtonMode="while-editing"
          />
          {search.length > 0 ? (
            <Pressable
              style={styles.clearSearchBtn}
              onPress={() => setSearch('')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <MaterialCommunityIcons
                name="close-circle"
                size={18}
                color={theme.textMuted}
              />
            </Pressable>
          ) : null}
          <Pressable
            style={({ pressed }) => [
              styles.inlineScanBtn,
              pressed && styles.inlineScanBtnPressed,
            ]}
            onPress={() => {
              hapticSelect();
              setScannerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Scan barcode"
          >
            <MaterialCommunityIcons
              name="barcode-scan"
              size={20}
              color={theme.sheetAccent}
            />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryList}
        >
          {[ALL_ITEMS_LABEL, ...categories].map((category) => {
            const active = selectedCategory === category;
            return (
              <ScalePressable
                key={category}
                scaleTo={0.96}
                haptic="select"
                contentStyle={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  triggerLayoutAnimation(160);
                  setSelectedCategory(category);
                }}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {category}
                </Text>
              </ScalePressable>
            );
          })}
        </ScrollView>
      </View>

      {/* 2-Column TindaMind Product Grid */}
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={2}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.gridContent,
          cartStats.count > 0 && styles.gridContentWithCart,
        ]}
        columnWrapperStyle={styles.gridRow}
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            cartQuantity={cart[item.id] ?? 0}
            onPress={handleAddToCart}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No items found.</Text>
            <Text style={styles.emptySubtitle}>Try another word or tap All.</Text>
          </View>
        }
      />

      {/* Sticky Bottom Cart Summary Bar above floating nav bar */}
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
        <Pressable
          style={styles.cartDock}
          onPress={() => {
            hapticSelect();
            setCheckoutOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Open current order with ${cartStats.count} items, subtotal ${formatPeso(cartStats.total)}`}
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
      </Animated.View>

      <FloatingToast
        toast={toast}
        onDismiss={() => setToast(null)}
        extraBottomOffset={hasCartItems ? 74 : 0}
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
    controls: {
      backgroundColor: theme.background,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      gap: 10,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
      borderRadius: 14,
      paddingLeft: 14,
      paddingRight: 6,
      minHeight: 46,
    },
    searchInput: {
      flex: 1,
      paddingVertical: 10,
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    clearSearchBtn: {
      padding: 4,
    },
    inlineScanBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inlineScanBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    categoryList: {
      gap: 6,
      paddingRight: 8,
    },
    chip: {
      paddingHorizontal: 14,
      minHeight: 34,
      borderRadius: 999,
      backgroundColor: theme.isDark ? '#181818' : '#F1F5F9',
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: theme.sheetAccent,
    },
    chipText: {
      fontSize: 12.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    chipTextActive: {
      color: '#FFFFFF',
      fontFamily: FONTS.semiBold,
    },
    gridContent: {
      paddingHorizontal: 14,
      paddingTop: 2,
      paddingBottom: FLOATING_TAB_CLEARANCE + 8,
      gap: 10,
    },
    gridContentWithCart: {
      paddingBottom: FLOATING_TAB_CLEARANCE + 80,
    },
    gridRow: {
      gap: 10,
    },
    emptyBox: {
      paddingVertical: 48,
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
      backgroundColor: theme.accent,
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
