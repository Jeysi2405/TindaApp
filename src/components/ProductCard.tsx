import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import type { Product } from '../types/models';
import { AnimatedPop, FadeSlideIn, ScalePressable } from './Motion';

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
    <ScalePressable
      onPress={() => onPress(product)}
      disabled={isOutOfStock}
      scaleTo={0.96}
      haptic="tap"
      style={styles.wrapper}
      contentStyle={[
        styles.card,
        cartQuantity > 0 && styles.cardSelected,
        isOutOfStock && styles.cardDisabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatPeso(product.unit_price)}, ${product.current_stock} left`}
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
          <AnimatedPop triggerKey={lineSubtotal} peakScale={1.1}>
            <Text style={styles.lineSubtotal}>{formatPeso(lineSubtotal)}</Text>
          </AnimatedPop>
        ) : null}
      </View>

      {cartQuantity > 0 && onDecrement ? (
        <FadeSlideIn offsetY={6} duration={150}>
          <View style={styles.stepperRow}>
            <ScalePressable
              scaleTo={0.9}
              haptic="tap"
              contentStyle={styles.stepperBtn}
              onPress={() => onDecrement(product)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Remove one ${product.name}`}
            >
              <Text style={styles.stepperBtnText}>−</Text>
            </ScalePressable>
            <AnimatedPop triggerKey={cartQuantity} peakScale={1.22}>
              <Text style={styles.stepperCount}>{cartQuantity}</Text>
            </AnimatedPop>
            <ScalePressable
              scaleTo={0.9}
              haptic="tap"
              contentStyle={[
                styles.stepperBtn,
                styles.stepperBtnAdd,
                atMaxStock && styles.stepperBtnDisabled,
              ]}
              disabled={atMaxStock}
              onPress={() => onPress(product)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Add one ${product.name}`}
            >
              <Text style={styles.stepperBtnAddText}>+</Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>
      ) : null}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  card: {
    flex: 1,
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    minHeight: 126,
    justifyContent: 'space-between',
  },
  cardSelected: {
    borderColor: DARK_THEME.accent,
    backgroundColor: DARK_THEME.surfaceElevated,
  },
  cardDisabled: {
    opacity: 0.48,
    backgroundColor: DARK_THEME.surfaceSubtle,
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
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  name: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
    marginVertical: 7,
    lineHeight: 18,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  price: {
    fontSize: 15,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.accentBright,
  },
  lineSubtotal: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.okText,
  },
  stockPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  stockPillOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  stockPillLow: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  stockPillOut: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  stockText: {
    fontSize: 10,
    fontFamily: FONTS.bold,
  },
  stockTextOk: {
    color: DARK_THEME.okText,
  },
  stockTextLow: {
    color: DARK_THEME.warnText,
  },
  stockTextOut: {
    color: DARK_THEME.dangerText,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    padding: 3,
  },
  stepperBtn: {
    width: 34,
    height: 32,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnAdd: {
    backgroundColor: DARK_THEME.accentDeep,
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  stepperBtnText: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  stepperBtnAddText: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  stepperCount: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
    minWidth: 24,
    textAlign: 'center',
  },
});
