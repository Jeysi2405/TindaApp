import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import { hapticSelect } from '../utils/haptics';
import { AnimatedPop } from './Motion';

export interface DailySummaryHeaderProps {
  todayRevenue: number;
  todayTransactions: number;
  lowStockCount: number;
  onPressLowStock?: () => void;
  onPressSales?: () => void;
}

/**
 * Unified horizontal daily summary bar at the top of the Sell screen.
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
    <View style={styles.wrapper}>
      <View style={styles.strip}>
        <Pressable
          style={({ pressed }) => [
            styles.segment,
            styles.segmentWide,
            pressed && styles.segmentPressed,
          ]}
          onPress={() => {
            hapticSelect();
            onPressSales?.();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Today ${formatPeso(todayRevenue)}`}
        >
          <Text style={styles.label}>TODAY</Text>
          <AnimatedPop triggerKey={todayRevenue} peakScale={1.06}>
            <Text
              style={styles.valueRevenue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatPeso(todayRevenue)}
            </Text>
          </AnimatedPop>
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={({ pressed }) => [
            styles.segment,
            pressed && styles.segmentPressed,
          ]}
          onPress={() => {
            hapticSelect();
            onPressSales?.();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${todayTransactions} sales today`}
        >
          <Text style={styles.label}>SALES</Text>
          <AnimatedPop triggerKey={todayTransactions} peakScale={1.12}>
            <Text style={styles.value}>{todayTransactions}</Text>
          </AnimatedPop>
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={({ pressed }) => [
            styles.segment,
            pressed && styles.segmentPressed,
          ]}
          onPress={() => {
            hapticSelect();
            onPressLowStock?.();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${lowStockCount} low stock items`}
        >
          <Text style={styles.label}>LOW</Text>
          <View style={styles.lowValueRow}>
            <View
              style={[
                styles.statusDot,
                hasLowStock ? styles.dotWarn : styles.dotOk,
              ]}
            />
            <AnimatedPop triggerKey={lowStockCount} peakScale={1.12}>
              <Text
                style={[
                  styles.value,
                  hasLowStock ? styles.valueWarn : styles.valueOk,
                ]}
              >
                {lowStockCount}
              </Text>
            </AnimatedPop>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: DARK_THEME.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: DARK_THEME.surface,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DARK_THEME.border,
    overflow: 'hidden',
  },
  segment: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  segmentWide: {
    flex: 1.45,
  },
  segmentPressed: {
    backgroundColor: DARK_THEME.surfaceElevated,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: DARK_THEME.borderStrong,
  },
  label: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textMuted,
    letterSpacing: 0.6,
  },
  valueRevenue: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.accentBright,
    marginTop: 2,
  },
  value: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
    marginTop: 2,
  },
  lowValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotWarn: {
    backgroundColor: DARK_THEME.warnText,
  },
  dotOk: {
    backgroundColor: DARK_THEME.okText,
  },
  valueWarn: {
    color: DARK_THEME.warnText,
    marginTop: 0,
  },
  valueOk: {
    color: DARK_THEME.okText,
    marginTop: 0,
  },
});
