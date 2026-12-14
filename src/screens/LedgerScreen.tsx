import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { FadeSlideIn } from '../components';
import {
  formatPeso,
  getTodaySalesSummary,
  listRecentSales,
  listStockMovements,
  type DailySalesSummary,
} from '../services';
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type {
  SaleWithItems,
  StockMovementReason,
  StockMovementWithProduct,
} from '../types/models';
import { hapticSelect } from '../utils/haptics';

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

function RowDivider({
  styles,
}: {
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.dividerWrap}>
      <View style={styles.divider} />
    </View>
  );
}

export function LedgerScreen({ refreshSignal }: LedgerScreenProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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
      <View style={styles.topSection}>
        {/* Unified horizontal summary bar (Gestalt) */}
        <View style={styles.summaryStrip}>
          <View style={[styles.summarySegment, styles.summarySegmentWide]}>
            <Text style={styles.summaryLabel}>TODAY</Text>
            <Text
              style={styles.summaryValue}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatPeso(summary.totalRevenue)}
            </Text>
            <Text style={styles.summarySub} numberOfLines={1}>
              {summary.salesCount} {summary.salesCount === 1 ? 'sale' : 'sales'}{' '}
              · {summary.totalUnitsSold} items
            </Text>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summarySegment}>
            <Text style={styles.summaryLabel}>PROFIT</Text>
            <Text
              style={[styles.summaryValue, styles.profitValue]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatPeso(summary.estimatedProfit)}
            </Text>
            <Text style={styles.summarySub} numberOfLines={1}>
              Today&apos;s est.
            </Text>
          </View>
        </View>

        {/* Unified 2-option segmented tab bar (Jakob's Law) */}
        <View style={styles.segmentedTrack}>
          {(
            [
              { key: 'sales', label: `Sales (${sales.length})` },
              { key: 'movements', label: `Stock Log (${movements.length})` },
            ] as const
          ).map((tab) => {
            const active = section === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => {
                  if (!active) {
                    hapticSelect();
                    setSection(tab.key);
                  }
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FadeSlideIn
        key={section}
        style={styles.flexOne}
        offsetY={5}
        duration={150}
      >
        {section === 'sales' ? (
          <FlatList
            data={sales}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <RowDivider styles={styles} />}
            renderItem={({ item, index }) => {
              const isFirst = index === 0;
              const isLast = index === sales.length - 1;
              return (
                <View
                  style={[
                    styles.groupRow,
                    isFirst && styles.groupRowFirst,
                    isLast && styles.groupRowLast,
                  ]}
                >
                  <View style={styles.saleHeaderRow}>
                    <Text style={styles.saleTotal}>
                      {formatPeso(item.total_amount)}
                    </Text>
                    <Text style={styles.metaText}>
                      {formatShortTime(item.created_at)}
                    </Text>
                  </View>
                  <Text style={styles.metaText}>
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
              );
            }}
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
            ItemSeparatorComponent={() => <RowDivider styles={styles} />}
            renderItem={({ item, index }) => {
              const positive = item.delta_quantity > 0;
              const isFirst = index === 0;
              const isLast = index === movements.length - 1;
              return (
                <View
                  style={[
                    styles.groupRow,
                    styles.movementRow,
                    isFirst && styles.groupRowFirst,
                    isLast && styles.groupRowLast,
                  ]}
                >
                  <View style={styles.movementInfo}>
                    <Text style={styles.movementName}>
                      {item.product_name}
                    </Text>
                    <Text style={styles.metaText}>
                      {REASON_LABELS[item.reason]} ·{' '}
                      {formatShortTime(item.created_at)}
                    </Text>
                  </View>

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

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  flexOne: {
    flex: 1,
  },
  topSection: {
    backgroundColor: theme.background,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: 'hidden',
  },
  summarySegment: {
    flex: 1,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 2,
  },
  summarySegmentWide: {
    flex: 1.2,
  },
  summaryDivider: {
    width: 1,
    height: 36,
    backgroundColor: theme.border,
  },
  summaryLabel: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: theme.textMuted,
    letterSpacing: 0.6,
  },
  summaryValue: {
    fontSize: 18,
    fontFamily: FONTS.extraBold,
    color: theme.textPrimary,
  },
  profitValue: {
    color: theme.okText,
  },
  summarySub: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: theme.textMuted,
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: theme.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentBtnActive: {
    backgroundColor: theme.surfaceElevated,
  },
  segmentText: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    color: theme.textMuted,
  },
  segmentTextActive: {
    color: theme.textPrimary,
    fontFamily: FONTS.bold,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: FLOATING_TAB_CLEARANCE + 12,
  },
  groupRow: {
    backgroundColor: theme.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  groupRowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  groupRowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  dividerWrap: {
    backgroundColor: theme.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: theme.border,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.border,
    marginLeft: 14,
  },
  saleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  saleTotal: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  metaText: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: theme.textMuted,
  },
  itemsList: {
    gap: 2,
    marginTop: 4,
  },
  lineText: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    lineHeight: 18,
  },
  movementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 58,
  },
  movementInfo: {
    flex: 1,
    gap: 3,
  },
  movementName: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: theme.textPrimary,
    lineHeight: 19,
  },
  deltaText: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    textAlign: 'right',
    minWidth: 42,
  },
  deltaTextPositive: {
    color: theme.okText,
  },
  deltaTextNegative: {
    color: theme.dangerText,
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    color: theme.textSecondary,
    fontSize: 14,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
  });
}
