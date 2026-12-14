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
 * from the product name so the title stays crisp and the spec sits cleanly lower-left.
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
  const inCart = cartQuantity > 0;

  const { displayName, spec } = useMemo(
    () => parseNameAndSpec(product.name),
    [product.name]
  );

  const stockLabel = `${product.current_stock} left`;
  const hasSpec = spec !== null;
  const showTopStock = hasSpec || inCart;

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
      {/* Zone 1: Subtle top row — quiet stock count & emerald cart qty badge */}
      <View style={styles.topRow}>
        {showTopStock ? (
          <Text style={[styles.topStockText, stockToneStyle]} numberOfLines={1}>
            {stockLabel}
          </Text>
        ) : (
          <View />
        )}

        {inCart ? (
          <AnimatedPop
            triggerKey={cartQuantity}
            peakScale={1.18}
            style={styles.cartBadge}
          >
            <Text style={styles.cartBadgeText}>{cartQuantity}×</Text>
          </AnimatedPop>
        ) : null}
      </View>

      {/* Zone 2: Emphasized product name */}
      <View style={styles.nameWrap}>
        <Text style={styles.name} numberOfLines={2}>
          {displayName}
        </Text>
      </View>

      {/* Zone 3: Specs lower-left, emphasized tabular price lower-right */}
      <View style={styles.bottomRow}>
        <Text
          style={[styles.specText, !hasSpec && stockToneStyle]}
          numberOfLines={1}
        >
          {hasSpec ? spec : stockLabel}
        </Text>

        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
          {formatPeso(product.unit_price)}
        </Text>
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
      height: 132,
      backgroundColor: theme.isDark ? '#121212' : '#FFFFFF',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.isDark ? '#222222' : '#E2E8F0',
      padding: 14,
      justifyContent: 'space-between',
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
    topRow: {
      minHeight: 20,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
    },
    topStockText: {
      fontSize: 11,
      fontFamily: FONTS.medium,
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
    cartBadge: {
      minWidth: 26,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 6,
      backgroundColor: theme.sheetAccent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cartBadgeText: {
      fontSize: 11,
      fontFamily: FONTS.bold,
      color: '#FFFFFF',
      fontVariant: ['tabular-nums'],
    },
    nameWrap: {
      flex: 1,
      justifyContent: 'center',
      paddingVertical: 4,
    },
    name: {
      fontSize: 15.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      lineHeight: 20.5,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 8,
    },
    specText: {
      flexShrink: 1,
      fontSize: 12.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    price: {
      fontSize: 18.5,
      fontFamily: FONTS.extraBold,
      color: theme.sheetAccent,
      fontVariant: ['tabular-nums'],
      flexShrink: 0,
    },
  });
}
