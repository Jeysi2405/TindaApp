import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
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

export function DailySummaryHeader({
  todayRevenue,
  todayTransactions,
  lowStockCount,
  onPressLowStock,
  onPressSales,
}: DailySummaryHeaderProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    wrapper: {
      backgroundColor: theme.background,
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 6,
    },
    strip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      overflow: 'hidden',
    },
    segment: {
      flex: 1,
      minHeight: 52,
      paddingHorizontal: 12,
      paddingVertical: 8,
      justifyContent: 'center',
    },
    segmentWide: {
      flex: 1.45,
    },
    segmentPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    divider: {
      width: 1,
      height: 28,
      backgroundColor: theme.border,
    },
    label: {
      fontSize: 10,
      fontFamily: FONTS.semiBold,
      color: theme.textMuted,
      letterSpacing: 0.6,
    },
    valueRevenue: {
      fontSize: 15.5,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
      marginTop: 2,
    },
    value: {
      fontSize: 15.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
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
      backgroundColor: theme.warnSolid,
    },
    dotOk: {
      backgroundColor: theme.okSolid,
    },
    valueWarn: {
      color: theme.warnText,
      marginTop: 0,
    },
    valueOk: {
      color: theme.okText,
      marginTop: 0,
    },
  });
}
