import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import {
  getCategoryDotColor,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product } from '../types/models';
import { AnimatedPop, ScalePressable } from './Motion';

export interface ProductCardProps {
  product: Product;
  cartQuantity?: number;
  onPress: (product: Product) => void;
}

function formatSkuCode(product: Product): string {
  if (product.barcode && product.barcode.trim().length > 0) {
    return product.barcode.trim();
  }
  return product.id.toUpperCase();
}

export function ProductCard({
  product,
  cartQuantity = 0,
  onPress,
}: ProductCardProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const isOutOfStock = product.current_stock <= 0;
  const isLowStock =
    !isOutOfStock && product.current_stock <= product.low_stock_threshold;
  const atMaxStock = cartQuantity >= product.current_stock;
  const categoryDotColor = getCategoryDotColor(product.category);
  const skuLabel = formatSkuCode(product);

  return (
    <ScalePressable
      onPress={() => onPress(product)}
      disabled={isOutOfStock || atMaxStock}
      scaleTo={0.97}
      haptic="tap"
      style={styles.wrapper}
      contentStyle={[
        styles.card,
        cartQuantity > 0 && styles.cardSelected,
        isOutOfStock && styles.cardDisabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${product.category}, ${formatPeso(product.unit_price)}, ${product.current_stock} left`}
    >
      {/* Top row: Category dot + label on left, stock pill on right */}
      <View style={styles.topRow}>
        <View style={styles.categoryWrap}>
          <View
            style={[styles.categoryDot, { backgroundColor: categoryDotColor }]}
          />
          <Text style={styles.categoryText} numberOfLines={1}>
            {product.category}
          </Text>
        </View>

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
              styles.stockPillText,
              isOutOfStock
                ? styles.stockPillTextOut
                : isLowStock
                  ? styles.stockPillTextLow
                  : styles.stockPillTextOk,
            ]}
            numberOfLines={1}
          >
            {isOutOfStock ? 'Out' : `${product.current_stock} left`}
          </Text>
        </View>
      </View>

      {/* Body: Bold product name (max 2 lines) + muted SKU/code */}
      <View style={styles.bodyBlock}>
        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>
        <Text style={styles.skuText} numberOfLines={1}>
          {skuLabel}
        </Text>
      </View>

      {/* Bottom row: Bold price on left + crisp emerald '+' square add button (44dp) on right */}
      <View style={styles.bottomRow}>
        <View style={styles.priceCluster}>
          <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
            {formatPeso(product.unit_price)}
          </Text>
          {cartQuantity > 0 ? (
            <AnimatedPop triggerKey={cartQuantity} peakScale={1.2}>
              <Text style={styles.inCartText}>In cart: {cartQuantity}</Text>
            </AnimatedPop>
          ) : null}
        </View>

        <ScalePressable
          scaleTo={0.96}
          haptic="tap"
          disabled={isOutOfStock || atMaxStock}
          onPress={() => onPress(product)}
          contentStyle={[
            styles.addSquareBtn,
            (isOutOfStock || atMaxStock) && styles.addSquareBtnDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Add ${product.name} to order`}
        >
          <MaterialCommunityIcons name="plus" size={22} color="#FFFFFF" />
        </ScalePressable>
      </View>
    </ScalePressable>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    wrapper: {
      flex: 1,
    },
    card: {
      flex: 1,
      backgroundColor: theme.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 12,
      minHeight: 150,
      justifyContent: 'space-between',
      gap: 10,
    },
    cardSelected: {
      borderColor: theme.accent,
      backgroundColor: theme.isDark ? '#141414' : '#F0FDF4',
    },
    cardDisabled: {
      opacity: 0.48,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    categoryWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minWidth: 0,
    },
    categoryDot: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      flexShrink: 0,
    },
    categoryText: {
      flex: 1,
      fontSize: 10.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    stockPill: {
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: 999,
      flexShrink: 0,
    },
    stockPillOk: {
      backgroundColor: theme.okBg,
    },
    stockPillLow: {
      backgroundColor: theme.warnBg,
    },
    stockPillOut: {
      backgroundColor: theme.dangerBg,
    },
    stockPillText: {
      fontSize: 10,
      fontFamily: FONTS.bold,
    },
    stockPillTextOk: {
      color: theme.okText,
    },
    stockPillTextLow: {
      color: theme.warnText,
    },
    stockPillTextOut: {
      color: theme.dangerText,
    },
    bodyBlock: {
      gap: 3,
    },
    name: {
      fontSize: 13.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      lineHeight: 18.5,
    },
    skuText: {
      fontSize: 10.5,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
      letterSpacing: 0.2,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 8,
    },
    priceCluster: {
      flex: 1,
      gap: 2,
    },
    price: {
      fontSize: 16.5,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    inCartText: {
      fontSize: 10.5,
      fontFamily: FONTS.bold,
      color: theme.accentBright,
    },
    addSquareBtn: {
      width: 44,
      height: 44,
      borderRadius: 11,
      backgroundColor: theme.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addSquareBtnDisabled: {
      backgroundColor: theme.surfaceElevated,
      opacity: 0.5,
    },
  });
}
