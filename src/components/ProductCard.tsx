import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import type { Product } from '../types/models';

export interface ProductCardProps {
  product: Product;
  cartQuantity?: number;
  onPress: (product: Product) => void;
  onDecrement?: (product: Product) => void;
}

export function ProductCard({
  product,
  cartQuantity = 0,
  onPress,
  onDecrement,
}: ProductCardProps) {
  const isOutOfStock = product.current_stock <= 0;
  const isLowStock =
    !isOutOfStock && product.current_stock <= product.low_stock_threshold;
  const atMaxStock = cartQuantity >= product.current_stock;
  const lineSubtotal = roundCurrency(product.unit_price * cartQuantity);

  return (
    <Pressable
      onPress={() => onPress(product)}
      disabled={isOutOfStock}
      style={({ pressed }) => [
        styles.card,
        cartQuantity > 0 && styles.cardSelected,
        isOutOfStock && styles.cardDisabled,
        pressed && !isOutOfStock && styles.cardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatPeso(product.unit_price)}, stock ${product.current_stock}`}
    >
      <View style={styles.topRow}>
        <Text style={styles.category} numberOfLines={1}>
          {product.category}
        </Text>
        <View
          style={[
            styles.stockPill,
            isOutOfStock
              ? styles.stockPillOut
              : isLowStock
                ? styles.stockPillLow
                : styles.stockPillOk,
          ]}
        >
          <Text
            style={[
              styles.stockText,
              isOutOfStock
                ? styles.stockTextOut
                : isLowStock
                  ? styles.stockTextLow
                  : styles.stockTextOk,
            ]}
          >
            {isOutOfStock ? 'OUT' : `${product.current_stock} left`}
          </Text>
        </View>
      </View>

      <Text style={styles.name} numberOfLines={2}>
        {product.name}
      </Text>

      <View style={styles.priceRow}>
        <Text style={styles.price}>{formatPeso(product.unit_price)}</Text>
        {cartQuantity > 0 ? (
          <Text style={styles.lineSubtotal}>{formatPeso(lineSubtotal)}</Text>
        ) : null}
      </View>

      {cartQuantity > 0 && onDecrement ? (
        <View style={styles.stepperRow}>
          <Pressable
            style={styles.stepperBtn}
            onPress={() => onDecrement(product)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Decrease ${product.name} quantity`}
          >
            <Text style={styles.stepperBtnText}>−</Text>
          </Pressable>
          <Text style={styles.stepperCount}>{cartQuantity}</Text>
          <Pressable
            style={[
              styles.stepperBtn,
              styles.stepperBtnAdd,
              atMaxStock && styles.stepperBtnDisabled,
            ]}
            disabled={atMaxStock}
            onPress={() => onPress(product)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Increase ${product.name} quantity`}
          >
            <Text style={styles.stepperBtnAddText}>+</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    minHeight: 124,
    justifyContent: 'space-between',
  },
  cardSelected: {
    borderColor: '#0F766E',
    backgroundColor: '#F0FDFA',
  },
  cardDisabled: {
    opacity: 0.55,
    backgroundColor: '#F8FAFC',
  },
  cardPressed: {
    transform: [{ scale: 0.98 }],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  category: {
    flex: 1,
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  name: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginVertical: 6,
    lineHeight: 19,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  price: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F766E',
  },
  lineSubtotal: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },
  stockPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stockPillOk: {
    backgroundColor: '#ECFDF5',
  },
  stockPillLow: {
    backgroundColor: '#FEF3C7',
  },
  stockPillOut: {
    backgroundColor: '#FEE2E2',
  },
  stockText: {
    fontSize: 10,
    fontWeight: '800',
  },
  stockTextOk: {
    color: '#047857',
  },
  stockTextLow: {
    color: '#B45309',
  },
  stockTextOut: {
    color: '#B91C1C',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#99F6E4',
    padding: 3,
  },
  stepperBtn: {
    width: 36,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnAdd: {
    backgroundColor: '#0F766E',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  stepperBtnAddText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  stepperCount: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
    minWidth: 24,
    textAlign: 'center',
  },
});
