import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BarcodeScannerModal,
  CartCheckoutModal,
  DailySummaryHeader,
  ProductCard,
} from '../components';
import {
  formatPeso,
  getProductByBarcode,
  listCategories,
  listProducts,
  recordSale,
  roundCurrency,
  type DailySalesSummary,
} from '../services';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import type { CartItem, Product } from '../types/models';

export interface PosScreenProps {
  refreshSignal: number;
  todaySummary: DailySalesSummary;
  lowStockCount: number;
  onDataMutated: () => void;
  onPressLowStock: () => void;
  onPressSalesSummary: () => void;
}

export function PosScreen({
  refreshSignal,
  todaySummary,
  lowStockCount,
  onDataMutated,
  onPressLowStock,
  onPressSalesSummary,
}: PosScreenProps) {
  const db = useSQLiteContext();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listProducts(db, {
        search,
        category: selectedCategory,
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

  // Keep a full catalog map so cart lookups work across category/search filters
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

  const handleAddToCart = useCallback((product: Product) => {
    setCart((prev) => {
      const currentQty = prev[product.id] ?? 0;
      if (currentQty >= product.current_stock) {
        Alert.alert(
          'Stock Limit',
          `Only ${product.current_stock} in stock for ${product.name}.`
        );
        return prev;
      }
      return {
        ...prev,
        [product.id]: currentQty + 1,
      };
    });
  }, []);

  const handleDecrementFromCard = useCallback((product: Product) => {
    setCart((prev) => {
      const currentQty = prev[product.id] ?? 0;
      if (currentQty <= 1) {
        const next = { ...prev };
        delete next[product.id];
        return next;
      }
      return {
        ...prev,
        [product.id]: currentQty - 1,
      };
    });
  }, []);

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

  const handleBarcodeDetected = useCallback(
    async (barcode: string) => {
      setScannerOpen(false);
      try {
        const matched = await getProductByBarcode(db, barcode);
        if (!matched) {
          setSearch(barcode);
          setFeedbackBanner({
            text: `No item found for barcode "${barcode}".`,
            tone: 'warn',
          });
          return;
        }

        if (matched.current_stock <= 0) {
          setFeedbackBanner({
            text: `${matched.name} is out of stock.`,
            tone: 'warn',
          });
          return;
        }

        handleAddToCart(matched);
        setFeedbackBanner({
          text: `Scanned +1: ${matched.name} (${formatPeso(matched.unit_price)})`,
          tone: 'ok',
        });
      } catch (err) {
        console.error('Barcode lookup failed:', err);
        setFeedbackBanner({
          text: 'Could not look up scanned barcode.',
          tone: 'warn',
        });
      }
    },
    [db, handleAddToCart]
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

  const handleCompleteSale = useCallback(
    async (cashReceived: number) => {
      const result = await recordSale(db, {
        items: cartItems.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
        cashReceived,
      });

      setCart({});
      onDataMutated();
      setFeedbackBanner({
        text: `Sale saved • Total ${formatPeso(result.sale.total_amount)} | Sukli ${formatPeso(result.sale.change_amount)}`,
        tone: 'ok',
      });
      Alert.alert(
        'Sale Saved Offline',
        `Total: ${formatPeso(result.sale.total_amount)}\nCash: ${formatPeso(
          result.sale.cash_received
        )}\nChange (Sukli): ${formatPeso(result.sale.change_amount)}`
      );
    },
    [db, cartItems, onDataMutated]
  );

  return (
    <View style={styles.container}>
      <DailySummaryHeader
        todayRevenue={todaySummary.totalRevenue}
        todayTransactions={todaySummary.salesCount}
        lowStockCount={lowStockCount}
        onPressLowStock={onPressLowStock}
        onPressSales={onPressSalesSummary}
      />

      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search item name or barcode..."
            placeholderTextColor={DARK_THEME.textMuted}
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              setFeedbackBanner(null);
            }}
            clearButtonMode="while-editing"
          />
          <Pressable
            style={({ pressed }) => [
              styles.scanBtn,
              pressed && styles.scanBtnPressed,
            ]}
            onPress={() => setScannerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Scan product barcode with camera"
          >
            <Text style={styles.scanBtnText}>Scan</Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryList}
        >
          {['All', ...categories].map((category) => {
            const active = selectedCategory === category;
            return (
              <Pressable
                key={category}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCategory(category)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {feedbackBanner ? (
          <Pressable
            style={[
              styles.banner,
              feedbackBanner.tone === 'ok'
                ? styles.bannerOk
                : styles.bannerWarn,
            ]}
            onPress={() => setFeedbackBanner(null)}
          >
            <Text
              style={[
                styles.bannerText,
                feedbackBanner.tone === 'ok'
                  ? styles.bannerTextOk
                  : styles.bannerTextWarn,
              ]}
              numberOfLines={2}
            >
              {feedbackBanner.text}
            </Text>
            <Text style={styles.bannerDismiss}>Dismiss</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={2}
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
            onDecrement={handleDecrementFromCard}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No matching items</Text>
            <Text style={styles.emptySubtitle}>
              Try clearing your search or category filter.
            </Text>
          </View>
        }
      />

      {cartStats.count > 0 ? (
        <View style={styles.cartDock}>
          <View style={styles.cartDockTop}>
            <Text style={styles.cartDockSummary} numberOfLines={1}>
              Active Cart ({cartStats.count}{' '}
              {cartStats.count === 1 ? 'item' : 'items'}) • Subtotal{' '}
              {formatPeso(cartStats.total)}
            </Text>
            <Pressable
              style={styles.clearMiniBtn}
              onPress={() => setCart({})}
              hitSlop={6}
            >
              <Text style={styles.clearMiniText}>Clear</Text>
            </Pressable>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.cartBar,
              pressed && styles.cartBarPressed,
            ]}
            onPress={() => setCheckoutOpen(true)}
            accessibilityRole="button"
          >
            <View style={styles.cartBarLeft}>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{cartStats.count}</Text>
              </View>
              <Text style={styles.cartBarLabel}>Checkout</Text>
            </View>
            <Text style={styles.cartBarTotal}>
              {formatPeso(cartStats.total)}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <CartCheckoutModal
        visible={checkoutOpen}
        items={cartItems}
        onClose={() => setCheckoutOpen(false)}
        onUpdateQuantity={handleUpdateCartQuantity}
        onClearCart={() => {
          setCart({});
          setCheckoutOpen(false);
        }}
        onCompleteSale={handleCompleteSale}
      />

      <BarcodeScannerModal
        visible={scannerOpen}
        title="Scan Item for POS"
        subtitle="Scanned item will be added straight to the active cart"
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  controls: {
    backgroundColor: DARK_THEME.surface,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '600',
    color: DARK_THEME.textPrimary,
    minHeight: 46,
  },
  scanBtn: {
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    borderRadius: 10,
    paddingHorizontal: 16,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnPressed: {
    opacity: 0.85,
  },
  scanBtnText: {
    color: DARK_THEME.accentBright,
    fontSize: 14,
    fontWeight: '800',
  },
  categoryList: {
    gap: 6,
    paddingRight: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  chipActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  chipTextActive: {
    color: DARK_THEME.textPrimary,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 8,
  },
  bannerOk: {
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
  },
  bannerWarn: {
    backgroundColor: DARK_THEME.warnBg,
    borderWidth: 1,
    borderColor: DARK_THEME.warnBorder,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  bannerTextOk: {
    color: DARK_THEME.okText,
  },
  bannerTextWarn: {
    color: DARK_THEME.warnText,
  },
  bannerDismiss: {
    fontSize: 11,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  gridContent: {
    padding: 12,
    paddingBottom: FLOATING_TAB_CLEARANCE,
    gap: 10,
  },
  gridContentWithCart: {
    paddingBottom: 196,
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
    fontSize: 16,
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
  },
  cartDock: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 92,
    backgroundColor: DARK_THEME.surface,
    borderRadius: 16,
    padding: 8,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    gap: 6,
    elevation: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  cartDockTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  cartDockSummary: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  clearMiniBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: DARK_THEME.dangerBg,
    borderWidth: 1,
    borderColor: DARK_THEME.dangerBorder,
  },
  clearMiniText: {
    color: DARK_THEME.dangerText,
    fontSize: 11,
    fontWeight: '800',
  },
  cartBar: {
    backgroundColor: DARK_THEME.accentDeep,
    borderRadius: 12,
    paddingHorizontal: 16,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cartBarPressed: {
    opacity: 0.9,
  },
  cartBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  countPill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  cartBarLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  cartBarTotal: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
  },
});
