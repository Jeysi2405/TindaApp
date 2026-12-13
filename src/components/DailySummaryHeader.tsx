import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import { AnimatedPop, ScalePressable } from './Motion';

export interface DailySummaryHeaderProps {
  todayRevenue: number;
  todayTransactions: number;
  lowStockCount: number;
  onPressLowStock?: () => void;
  onPressSales?: () => void;
}

/**
 * Compact daily numbers strip at the top of the Sell screen.
 */
export function DailySummaryHeader({
  todayRevenue,
  todayTransactions,
  lowStockCount,
  onPressLowStock,
  onPressSales,
}: DailySummaryHeaderProps) {
  const hasLowStock = lowStockCount > 0;

  return (
    <View style={styles.container}>
      <ScalePressable
        style={styles.cardFlexWide}
        contentStyle={[styles.kpiCard, styles.kpiRevenue]}
        onPress={onPressSales}
        accessibilityRole="button"
        accessibilityLabel={`Today ${formatPeso(todayRevenue)}`}
      >
        <Text style={styles.kpiLabel}>TODAY</Text>
        <AnimatedPop triggerKey={todayRevenue} peakScale={1.08}>
          <Text
            style={styles.kpiValueRevenue}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatPeso(todayRevenue)}
          </Text>
        </AnimatedPop>
      </ScalePressable>

      <ScalePressable
        style={styles.cardFlex}
        contentStyle={styles.kpiCard}
        onPress={onPressSales}
        accessibilityRole="button"
        accessibilityLabel={`${todayTransactions} sales today`}
      >
        <Text style={styles.kpiLabel}>SALES</Text>
        <AnimatedPop triggerKey={todayTransactions} peakScale={1.15}>
          <Text style={styles.kpiValue}>{todayTransactions}</Text>
        </AnimatedPop>
      </ScalePressable>

      <ScalePressable
        style={styles.cardFlex}
        contentStyle={[
          styles.kpiCard,
          hasLowStock ? styles.kpiLowStockAlert : styles.kpiLowStockOk,
        ]}
        onPress={onPressLowStock}
        accessibilityRole="button"
        accessibilityLabel={`${lowStockCount} low stock items`}
      >
        <Text style={[styles.kpiLabel, hasLowStock && styles.kpiLabelAlert]}>
          LOW
        </Text>
        <AnimatedPop triggerKey={lowStockCount} peakScale={1.15}>
          <Text
            style={[
              styles.kpiValue,
              hasLowStock ? styles.kpiValueAlert : styles.kpiValueOk,
            ]}
          >
            {lowStockCount}
          </Text>
        </AnimatedPop>
      </ScalePressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: DARK_THEME.background,
    paddingHorizontal: 12,
    paddingBottom: 10,
    paddingTop: 10,
    gap: 8,
  },
  cardFlexWide: {
    flex: 1.4,
  },
  cardFlex: {
    flex: 1,
  },
  kpiCard: {
    backgroundColor: DARK_THEME.surface,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 10,
    minHeight: 60,
    justifyContent: 'center',
  },
  kpiRevenue: {
    borderColor: DARK_THEME.accentBorder,
    backgroundColor: DARK_THEME.surfaceElevated,
  },
  kpiLowStockAlert: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  kpiLowStockOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  kpiLabel: {
    fontSize: 10,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    letterSpacing: 0.6,
  },
  kpiLabelAlert: {
    color: DARK_THEME.warnText,
  },
  kpiValueRevenue: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.accentBright,
    marginTop: 2,
  },
  kpiValue: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
    marginTop: 2,
  },
  kpiValueAlert: {
    color: DARK_THEME.warnText,
  },
  kpiValueOk: {
    color: DARK_THEME.okText,
  },
});
