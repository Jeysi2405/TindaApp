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
    backgroundColor: '#F5F6F8',
  },
  summaryRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  profitValue: {
    color: '#059669',
  },
  metricSub: {
    fontSize: 11,
    color: '#64748B',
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
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#0F766E',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 12,
    gap: 8,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    color: '#0F172A',
  },
  timestamp: {
    fontSize: 11,
    color: '#64748B',
  },
  subText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
  },
  itemsList: {
    gap: 2,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  lineText: {
    fontSize: 12,
    color: '#334155',
  },
  deltaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  deltaBadgePositive: {
    backgroundColor: '#ECFDF5',
  },
  deltaBadgeNegative: {
    backgroundColor: '#FEF2F2',
  },
  deltaText: {
    fontSize: 13,
    fontWeight: '800',
  },
  deltaTextPositive: {
    color: '#047857',
  },
  deltaTextNegative: {
    color: '#B91C1C',
  },
  reasonTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F766E',
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  payloadText: {
    fontSize: 11,
    color: '#64748B',
    fontFamily: 'monospace',
    backgroundColor: '#F8FAFC',
    padding: 6,
    borderRadius: 6,
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
  },
});
