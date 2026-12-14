import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product } from '../types/models';
import { AnimatedPop, ScalePressable } from './Motion';

export interface ProductCardProps {
  product: Product;
  cartQuantity?: number;
  onPress: (product: Product) => void;
}

const TRAILING_SPEC_RE =
  /^(.*?)\s+(\d+(?:\.\d+)?\s*(?:ml|l|g|kg|mg|oz|pcs|pc|pack|packs|sachet|sachets|s|tabs|caps))$/i;

/**
 * Extracts a trailing unit/size spec (e.g. "295ml", "27.5g", "500ml", "150g")
 * from the product name so the title stays clean and the spec anchors lower-left.
 */
function parseNameAndSpec(rawName: string): {
  displayName: string;
  spec: string | null;
} {
  const trimmed = rawName.trim();
  const match = TRAILING_SPEC_RE.exec(trimmed);
  if (match && match[1].trim().length > 0) {
    return {
      displayName: match[1].trim(),
      spec: match[2].replace(/\s+/g, ''),
    };
  }
  return {
    displayName: trimmed,
    spec: null,
  };
}

function ProductCardInner({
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
  const inCart = cartQuantity > 0;

  const { displayName, spec } = useMemo(
    () => parseNameAndSpec(product.name),
    [product.name]
  );

  const stockLabel = `${product.current_stock} left`;
  const stockToneStyle = isOutOfStock
    ? styles.stockOut
    : isLowStock
      ? styles.stockLow
      : styles.stockOk;

  return (
    <ScalePressable
      onPress={() => onPress(product)}
      disabled={isOutOfStock || atMaxStock}
      scaleTo={0.97}
      haptic="tap"
      style={styles.wrapper}
      contentStyle={[
        styles.card,
        inCart && styles.cardSelected,
        isOutOfStock && styles.cardDisabled,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${displayName}${spec ? `, ${spec}` : ''}, ${formatPeso(product.unit_price)}, ${stockLabel}${inCart ? `, ${cartQuantity} in cart` : ''}`}
    >
      {/* Top-right corner reserved exclusively for compact emerald cart badge when selected */}
      {inCart ? (
        <AnimatedPop
          triggerKey={cartQuantity}
          peakScale={1.16}
          style={styles.cartBadge}
        >
          <Text style={styles.cartBadgeText}>{cartQuantity}×</Text>
        </AnimatedPop>
      ) : null}

      {/* Full-width product name anchored cleanly at the top (up to 3 lines, no truncation) */}
      <Text
        style={[styles.name, inCart && styles.nameWithBadge]}
        numberOfLines={3}
      >
        {displayName}
      </Text>

      {/* Bottom row: 2-line spec + stock stack lower-left, emphasized price lower-right */}
      <View style={styles.bottomRow}>
        <View style={styles.metaStack}>
          {spec ? (
            <Text style={styles.specText} numberOfLines={1}>
              {spec}
            </Text>
          ) : null}
          <Text style={[styles.stockText, stockToneStyle]} numberOfLines={1}>
            {stockLabel}
          </Text>
        </View>

        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
          {formatPeso(product.unit_price)}
        </Text>
      </View>
    </ScalePressable>
  );
}

export const ProductCard = React.memo(
  ProductCardInner,
  (prev, next) =>
    prev.cartQuantity === next.cartQuantity &&
    prev.onPress === next.onPress &&
    prev.product.id === next.product.id &&
    prev.product.name === next.product.name &&
    prev.product.unit_price === next.product.unit_price &&
    prev.product.current_stock === next.product.current_stock &&
    prev.product.low_stock_threshold === next.product.low_stock_threshold
);

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    wrapper: {
      flex: 1,
    },
    card: {
      height: 136,
      backgroundColor: theme.isDark ? '#121212' : '#FFFFFF',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.isDark ? '#222222' : '#E2E8F0',
      paddingHorizontal: 13,
      paddingVertical: 13,
      justifyContent: 'space-between',
      position: 'relative',
    },
    cardSelected: {
      borderWidth: 1.5,
      borderColor: theme.sheetAccent,
      backgroundColor: theme.isDark
        ? 'rgba(16, 185, 129, 0.06)'
        : 'rgba(5, 150, 105, 0.05)',
    },
    cardDisabled: {
      opacity: 0.45,
    },
    cartBadge: {
      position: 'absolute',
      top: 10,
      right: 10,
      minWidth: 26,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 6,
      backgroundColor: theme.sheetAccent,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2,
    },
    cartBadgeText: {
      fontSize: 11,
      fontFamily: FONTS.bold,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    name: {
      fontSize: 14.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
      lineHeight: 19,
    },
    nameWithBadge: {
      paddingRight: 30,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 6,
    },
    metaStack: {
      flexShrink: 1,
      gap: 1.5,
    },
    specText: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
      lineHeight: 15,
    },
    stockText: {
      fontSize: 11.5,
      fontFamily: FONTS.medium,
      lineHeight: 15,
    },
    stockOk: {
      color: theme.textMuted,
    },
    stockLow: {
      color: theme.warnText,
      fontFamily: FONTS.semiBold,
    },
    stockOut: {
      color: theme.dangerText,
      fontFamily: FONTS.semiBold,
    },
    price: {
      fontSize: 19,
      fontFamily: FONTS.extraBold,
      color: theme.sheetAccent,
      fontVariant: ['tabular-nums'],
      lineHeight: 22,
      flexShrink: 0,
    },
  });
}
