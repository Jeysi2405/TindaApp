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
      scaleTo={0.97}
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
      <View style={styles.topBlock}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.stockRow}>
          <View
            style={[
              styles.stockDot,
              isOutOfStock
                ? styles.dotOut
                : isLowStock
                  ? styles.dotLow
                  : styles.dotOk,
            ]}
          />
          <Text
            style={[
              styles.stockText,
              isOutOfStock
                ? styles.stockTextOut
                : isLowStock
                  ? styles.stockTextLow
                  : styles.stockTextMuted,
            ]}
          >
            {isOutOfStock ? 'Out of stock' : `${product.current_stock} left`}
          </Text>
        </View>
      </View>

      <View style={styles.bottomBlock}>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatPeso(product.unit_price)}</Text>
          {cartQuantity > 0 ? (
            <AnimatedPop triggerKey={lineSubtotal} peakScale={1.08}>
              <Text style={styles.lineSubtotal}>{formatPeso(lineSubtotal)}</Text>
            </AnimatedPop>
          ) : null}
        </View>

        {cartQuantity > 0 && onDecrement ? (
          <FadeSlideIn offsetY={5} duration={140}>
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
              <AnimatedPop triggerKey={cartQuantity} peakScale={1.2}>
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
      </View>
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
    borderRadius: 12,
    padding: 11,
    minHeight: 112,
    justifyContent: 'space-between',
    gap: 10,
  },
  cardSelected: {
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
  },
  cardDisabled: {
    opacity: 0.45,
    backgroundColor: DARK_THEME.surfaceSubtle,
  },
  topBlock: {
    gap: 5,
  },
  name: {
    fontSize: 13.5,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
    lineHeight: 18.5,
  },
  stockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stockDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
  stockText: {
    fontSize: 11,
    fontFamily: FONTS.medium,
  },
  stockTextMuted: {
    color: DARK_THEME.textMuted,
  },
  stockTextLow: {
    color: DARK_THEME.warnText,
  },
  stockTextOut: {
    color: DARK_THEME.dangerText,
  },
  bottomBlock: {
    gap: 8,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  price: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.accentBright,
  },
  lineSubtotal: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.okText,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 9,
    padding: 3,
  },
  stepperBtn: {
    width: 34,
    height: 32,
    borderRadius: 7,
    backgroundColor: DARK_THEME.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnAdd: {
    backgroundColor: DARK_THEME.accentDeep,
  },
  stepperBtnDisabled: {
    opacity: 0.38,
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
