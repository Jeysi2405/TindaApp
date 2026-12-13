import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { FadeSlideIn, ScalePressable } from '../components';
import {
  formatPeso,
  getTodaySalesSummary,
  listRecentSales,
  listStockMovements,
  type DailySalesSummary,
} from '../services';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import { FONTS } from '../theme/typography';
import type {
  SaleWithItems,
  StockMovementReason,
  StockMovementWithProduct,
} from '../types/models';

export interface LedgerScreenProps {
  refreshSignal: number;
}

type LedgerSection = 'sales' | 'movements';

const REASON_LABELS: Record<StockMovementReason, string> = {
  SALE: 'Sold',
  RESTOCK: 'Added',
  ADJUSTMENT: 'Fixed',
};

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function LedgerScreen({ refreshSignal }: LedgerScreenProps) {
  const db = useSQLiteContext();
  const [section, setSection] = useState<LedgerSection>('sales');
  const [summary, setSummary] = useState<DailySalesSummary>({
    salesCount: 0,
    totalRevenue: 0,
    estimatedProfit: 0,
    totalUnitsSold: 0,
  });
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [movements, setMovements] = useState<StockMovementWithProduct[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getTodaySalesSummary(db),
      listRecentSales(db, 30),
      listStockMovements(db, 60),
    ])
      .then(([today, recentSales, recentMovements]) => {
        if (!cancelled) {
          setSummary(today);
          setSales(recentSales);
          setMovements(recentMovements);
        }
      })
      .catch((err) => {
        console.error('Failed to load sales history:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  return (
    <View style={styles.container}>
      <View style={styles.summaryRow}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>TODAY</Text>
          <Text style={styles.metricValue}>
            {formatPeso(summary.totalRevenue)}
          </Text>
          <Text style={styles.metricSub}>
            {summary.salesCount} {summary.salesCount === 1 ? 'sale' : 'sales'} ·{' '}
            {summary.totalUnitsSold} items
          </Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>PROFIT</Text>
          <Text style={[styles.metricValue, styles.profitValue]}>
            {formatPeso(summary.estimatedProfit)}
          </Text>
          <Text style={styles.metricSub}>Today&apos;s estimate</Text>
        </View>
      </View>

      <View style={styles.segmentRow}>
        {(
          [
            { key: 'sales', label: `Sales (${sales.length})` },
            { key: 'movements', label: `Stock Log (${movements.length})` },
          ] as const
        ).map((tab) => {
          const active = section === tab.key;
          return (
            <ScalePressable
              key={tab.key}
              scaleTo={0.96}
              haptic="select"
              style={styles.flexOne}
              contentStyle={[
                styles.segmentBtn,
                active && styles.segmentBtnActive,
              ]}
              onPress={() => setSection(tab.key)}
            >
              <Text
                style={[styles.segmentText, active && styles.segmentTextActive]}
              >
                {tab.label}
              </Text>
            </ScalePressable>
          );
        })}
      </View>

      <FadeSlideIn key={section} style={styles.flexOne} offsetY={6} duration={160}>
        {section === 'sales' ? (
          <FlatList
            data={sales}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.cardRow}>
                  <Text style={styles.cardTitle}>
                    {formatPeso(item.total_amount)}
                  </Text>
                  <Text style={styles.timestamp}>
                    {formatShortTime(item.created_at)}
                  </Text>
                </View>
                <Text style={styles.subText}>
                  Cash {formatPeso(item.cash_received)} · Change{' '}
                  {formatPeso(item.change_amount)}
                </Text>
                <View style={styles.itemsList}>
                  {item.items.map((line) => (
                    <Text key={line.id} style={styles.lineText}>
                      {line.quantity}× {line.product_name} ·{' '}
                      {formatPeso(line.price_at_sale)}
                    </Text>
                  ))}
                </View>
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No sales yet.</Text>
              </View>
            }
          />
        ) : (
          <FlatList
            data={movements}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const positive = item.delta_quantity > 0;
              return (
                <View style={styles.card}>
                  <View style={styles.cardRow}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.product_name}
                    </Text>
                    <View
                      style={[
                        styles.deltaBadge,
                        positive
                          ? styles.deltaBadgePositive
                          : styles.deltaBadgeNegative,
                      ]}
                    >
                      <Text
                        style={[
                          styles.deltaText,
                          positive
                            ? styles.deltaTextPositive
                            : styles.deltaTextNegative,
                        ]}
                      >
                        {positive
                          ? `+${item.delta_quantity}`
                          : `${item.delta_quantity}`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.cardRow}>
                    <Text style={styles.reasonTag}>
                      {REASON_LABELS[item.reason]}
                    </Text>
                    <Text style={styles.timestamp}>
                      {formatShortTime(item.created_at)}
                    </Text>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No stock changes yet.</Text>
              </View>
            }
          />
        )}
      </FadeSlideIn>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  flexOne: {
    flex: 1,
  },
  summaryRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 3,
  },
  metricLabel: {
    fontSize: 10,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 19,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
  },
  profitValue: {
    color: DARK_THEME.okText,
  },
  metricSub: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textMuted,
  },
  segmentRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 8,
  },
  segmentBtn: {
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surface,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  segmentText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },
  listContent: {
    padding: 12,
    gap: 9,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 6,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  timestamp: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
  },
  subText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textSecondary,
  },
  itemsList: {
    gap: 3,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: DARK_THEME.border,
  },
  lineText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textSecondary,
  },
  deltaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  deltaBadgePositive: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  deltaBadgeNegative: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  deltaText: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
  },
  deltaTextPositive: {
    color: DARK_THEME.okText,
  },
  deltaTextNegative: {
    color: DARK_THEME.dangerText,
  },
  reasonTag: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.accentBright,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    color: DARK_THEME.textSecondary,
    fontSize: 14,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
});
