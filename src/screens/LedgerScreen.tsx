import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatPeso,
  getTodaySalesSummary,
  listPendingOutboxMutations,
  listRecentSales,
  listStockMovements,
  type DailySalesSummary,
} from '../services';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import type {
  OutboxMutation,
  SaleWithItems,
  StockMovementWithProduct,
} from '../types/models';

export interface LedgerScreenProps {
  refreshSignal: number;
}

type LedgerSection = 'sales' | 'movements' | 'outbox';

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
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
  const [outbox, setOutbox] = useState<OutboxMutation[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getTodaySalesSummary(db),
      listRecentSales(db, 30),
      listStockMovements(db, 60),
      listPendingOutboxMutations(db, 100),
    ])
      .then(([today, recentSales, recentMovements, pendingOutbox]) => {
        if (!cancelled) {
          setSummary(today);
          setSales(recentSales);
          setMovements(recentMovements);
          setOutbox(pendingOutbox);
        }
      })
      .catch((err) => {
        console.error('Failed to load ledger:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  return (
    <View style={styles.container}>
      <View style={styles.summaryRow}>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Today&apos;s Sales</Text>
          <Text style={styles.metricValue}>
            {formatPeso(summary.totalRevenue)}
          </Text>
          <Text style={styles.metricSub}>
            {summary.salesCount} receipts • {summary.totalUnitsSold} pcs
          </Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricLabel}>Est. Gross Profit</Text>
          <Text style={[styles.metricValue, styles.profitValue]}>
            {formatPeso(summary.estimatedProfit)}
          </Text>
          <Text style={styles.metricSub}>Outbox queued: {outbox.length}</Text>
        </View>
      </View>

      <View style={styles.segmentRow}>
        {(
          [
            { key: 'sales', label: `Sales (${sales.length})` },
            { key: 'movements', label: `Stock Deltas (${movements.length})` },
            { key: 'outbox', label: `Outbox (${outbox.length})` },
          ] as const
        ).map((tab) => {
          const active = section === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              onPress={() => setSection(tab.key)}
            >
              <Text
                style={[styles.segmentText, active && styles.segmentTextActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {section === 'sales' ? (
        <FlatList
          data={sales}
          keyExtractor={(item) => item.id}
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
                Cash: {formatPeso(item.cash_received)} • Change:{' '}
                {formatPeso(item.change_amount)}
              </Text>
              <View style={styles.itemsList}>
                {item.items.map((line) => (
                  <Text key={line.id} style={styles.lineText}>
                    • {line.quantity}x {line.product_name} @{' '}
                    {formatPeso(line.price_at_sale)}
                  </Text>
                ))}
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                No sales recorded yet. Complete a sale on the POS tab.
              </Text>
            </View>
          }
        />
      ) : null}

      {section === 'movements' ? (
        <FlatList
          data={movements}
          keyExtractor={(item) => item.id}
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
                  <Text style={styles.reasonTag}>{item.reason}</Text>
                  <Text style={styles.timestamp}>
                    {formatShortTime(item.created_at)}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      ) : null}

      {section === 'outbox' ? (
        <FlatList
          data={outbox}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.cardTitle}>
                  {item.entity_table} • {item.action}
                </Text>
                <Text style={styles.timestamp}>
                  {formatShortTime(item.queued_at)}
                </Text>
              </View>
              <Text style={styles.subText}>Entity ID: {item.entity_id}</Text>
              <Text style={styles.payloadText} numberOfLines={3}>
                {item.payload}
              </Text>
            </View>
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  summaryRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: DARK_THEME.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 4,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  profitValue: {
    color: DARK_THEME.okText,
  },
  metricSub: {
    fontSize: 11,
    color: DARK_THEME.textMuted,
    fontWeight: '600',
  },
  segmentRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surface,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  segmentTextActive: {
    color: DARK_THEME.textPrimary,
  },
  listContent: {
    padding: 12,
    gap: 8,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 10,
    padding: 12,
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
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  timestamp: {
    fontSize: 11,
    color: DARK_THEME.textMuted,
  },
  subText: {
    fontSize: 12,
    color: DARK_THEME.textSecondary,
    fontWeight: '600',
  },
  itemsList: {
    gap: 2,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: DARK_THEME.border,
  },
  lineText: {
    fontSize: 12,
    color: DARK_THEME.textSecondary,
  },
  deltaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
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
    fontSize: 13,
    fontWeight: '800',
  },
  deltaTextPositive: {
    color: DARK_THEME.okText,
  },
  deltaTextNegative: {
    color: DARK_THEME.dangerText,
  },
  reasonTag: {
    fontSize: 11,
    fontWeight: '800',
    color: DARK_THEME.accentBright,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  payloadText: {
    fontSize: 11,
    color: DARK_THEME.textSecondary,
    fontFamily: 'monospace',
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    padding: 8,
    borderRadius: 6,
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    color: DARK_THEME.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
});
