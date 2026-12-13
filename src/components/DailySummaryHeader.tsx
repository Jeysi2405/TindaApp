import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';

export interface DailySummaryHeaderProps {
  todayRevenue: number;
  todayTransactions: number;
  lowStockCount: number;
  onPressLowStock?: () => void;
  onPressSales?: () => void;
}

/**
 * Compact, high-contrast Daily Summary KPI strip displayed at the top of the
 * home screen for instant visibility behind a sari-sari store counter.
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
      <Pressable
        style={({ pressed }) => [
          styles.kpiCard,
          styles.kpiRevenue,
          pressed && styles.kpiPressed,
        ]}
        onPress={onPressSales}
        accessibilityRole="button"
        accessibilityLabel={`Today's sales ${formatPeso(todayRevenue)}`}
      >
        <Text style={styles.kpiLabel}>TODAY&apos;S SALES</Text>
        <Text style={styles.kpiValueRevenue} numberOfLines={1} adjustsFontSizeToFit>
          {formatPeso(todayRevenue)}
        </Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.kpiCard, pressed && styles.kpiPressed]}
        onPress={onPressSales}
        accessibilityRole="button"
        accessibilityLabel={`${todayTransactions} transactions today`}
      >
        <Text style={styles.kpiLabel}>TRANSACTIONS</Text>
        <Text style={styles.kpiValue}>{todayTransactions}</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.kpiCard,
          hasLowStock ? styles.kpiLowStockAlert : styles.kpiLowStockOk,
          pressed && styles.kpiPressed,
        ]}
        onPress={onPressLowStock}
        accessibilityRole="button"
        accessibilityLabel={`${lowStockCount} low stock items`}
      >
        <Text
          style={[
            styles.kpiLabel,
            hasLowStock && styles.kpiLabelAlert,
          ]}
        >
          LOW STOCK
        </Text>
        <Text
          style={[
            styles.kpiValue,
            hasLowStock ? styles.kpiValueAlert : styles.kpiValueOk,
          ]}
        >
          {lowStockCount}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#0F766E',
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 2,
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    minHeight: 58,
    justifyContent: 'center',
  },
  kpiRevenue: {
    flex: 1.35,
  },
  kpiLowStockAlert: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  kpiLowStockOk: {
    backgroundColor: '#ECFDF5',
  },
  kpiPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  kpiLabelAlert: {
    color: '#92400E',
  },
  kpiValueRevenue: {
    fontSize: 17,
    fontWeight: '900',
    color: '#0F766E',
    marginTop: 2,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  kpiValueAlert: {
    color: '#B45309',
  },
  kpiValueOk: {
    color: '#047857',
  },
});
