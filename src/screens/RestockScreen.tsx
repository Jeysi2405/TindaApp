import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  DAY_OF_WEEK_LABELS,
  formatPeso,
  listCachedRestockSuggestions,
  markSuggestionAsRestocked,
  refreshDemandForecasts,
  roundCurrency,
  seedDemoSalesHistory,
} from '../services';
import {
  androidLiteRtBackend,
  triggerImmediateBackgroundForecastAsync,
} from '../services/nativeLiteRtBridge';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import type { RestockSuggestion, RestockUrgency } from '../types/models';

export interface RestockScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

const URGENCY_LABELS: Record<RestockUrgency, string> = {
  CRITICAL: 'URGENT',
  HIGH: 'HIGH PRIORITY',
  MEDIUM: 'RESTOCK SOON',
  OK: 'WELL STOCKED',
};

export function RestockScreen({
  refreshSignal,
  onDataMutated,
}: RestockScreenProps) {
  const db = useSQLiteContext();
  const [suggestions, setSuggestions] = useState<RestockSuggestion[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let cached = await listCachedRestockSuggestions(db);
      if (cached.length === 0) {
        const fresh = await refreshDemandForecasts(db, {
          backend: androidLiteRtBackend,
        });
        cached = fresh.suggestions;
      }
      if (!cancelled) {
        setSuggestions(cached);
      }
    })().catch((err) => {
      console.error('Failed to load restock suggestions:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  const stats = useMemo(() => {
    let itemsNeedingRestock = 0;
    let totalRestockCost = 0;
    let litertCount = 0;
    let wmaCount = 0;

    for (const s of suggestions) {
      if (s.recommended_restock_qty > 0) {
        itemsNeedingRestock += 1;
        totalRestockCost = roundCurrency(
          totalRestockCost + s.estimated_restock_cost
        );
      }
      if (s.model_source === 'LITERT') {
        litertCount += 1;
      } else {
        wmaCount += 1;
      }
    }

    return { itemsNeedingRestock, totalRestockCost, litertCount, wmaCount };
  }, [suggestions]);

  const visibleSuggestions = useMemo(() => {
    if (showAll) return suggestions;
    return suggestions.filter((s) => s.recommended_restock_qty > 0);
  }, [suggestions, showAll]);

  const handleRecalculate = useCallback(async () => {
    setRecalculating(true);
    try {
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      setSuggestions(fresh.suggestions);
      // Also enqueue WorkManager background verification without blocking UI
      triggerImmediateBackgroundForecastAsync().catch(() => {});
      setBanner(
        `Forecasts refreshed offline (${fresh.litertCount} LiteRT, ${fresh.wmaFallbackCount} WMA fallback).`
      );
    } catch (err) {
      Alert.alert(
        'Forecast Error',
        err instanceof Error ? err.message : 'Unable to refresh forecasts.'
      );
    } finally {
      setRecalculating(false);
    }
  }, [db]);

  const handleLoadDemoHistory = useCallback(async () => {
    setSeedingDemo(true);
    try {
      const seeded = await seedDemoSalesHistory(db);
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      setSuggestions(fresh.suggestions);
      onDataMutated();
      setBanner(
        seeded.salesCreated > 0
          ? `Loaded 21 days of local demo sales (${seeded.unitsSold} pcs). ${fresh.litertCount} items using LiteRT, ${fresh.wmaFallbackCount} using WMA.`
          : 'Demo sales history already loaded.'
      );
    } catch (err) {
      Alert.alert(
        'Demo Seed Failed',
        err instanceof Error ? err.message : 'Could not seed demo history.'
      );
    } finally {
      setSeedingDemo(false);
    }
  }, [db, onDataMutated]);

  const handleMarkAsRestocked = useCallback(
    async (item: RestockSuggestion) => {
      if (item.recommended_restock_qty <= 0) return;
      setRestockingId(item.product_id);
      try {
        const res = await markSuggestionAsRestocked(
          db,
          item.product_id,
          item.recommended_restock_qty
        );
        const updatedList = await listCachedRestockSuggestions(db);
        setSuggestions(updatedList);
        onDataMutated();
        setBanner(
          `Restocked +${item.recommended_restock_qty} • ${item.product_name} (Stock now: ${res.updatedStock})`
        );
      } catch (err) {
        Alert.alert(
          'Restock Failed',
          err instanceof Error ? err.message : 'Failed to log restock delta.'
        );
      } finally {
        setRestockingId(null);
      }
    },
    [db, onDataMutated]
  );

  return (
    <View style={styles.container}>
      <View style={styles.summaryPanel}>
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>TO RESTOCK</Text>
            <Text style={styles.kpiValue}>{stats.itemsNeedingRestock} items</Text>
          </View>
          <View style={[styles.kpiCard, styles.kpiCostCard]}>
            <Text style={styles.kpiLabel}>EST. RESTOCK COST</Text>
            <Text style={styles.kpiCostValue}>
              {formatPeso(stats.totalRestockCost)}
            </Text>
          </View>
        </View>

        <View style={styles.engineRow}>
          <Text style={styles.engineInfo}>
            On-Device AI: {stats.litertCount} LiteRT • {stats.wmaCount} WMA
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.refreshBtn,
              pressed && styles.pressed,
            ]}
            disabled={recalculating}
            onPress={() => {
              handleRecalculate().catch(() => {});
            }}
          >
            {recalculating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.refreshBtnText}>Recalculate</Text>
            )}
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          <Pressable
            style={[styles.filterChip, !showAll && styles.filterChipActive]}
            onPress={() => setShowAll(false)}
          >
            <Text
              style={[
                styles.filterChipText,
                !showAll && styles.filterChipTextActive,
              ]}
            >
              Restock List ({stats.itemsNeedingRestock})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.filterChip, showAll && styles.filterChipActive]}
            onPress={() => setShowAll(true)}
          >
            <Text
              style={[
                styles.filterChipText,
                showAll && styles.filterChipTextActive,
              ]}
            >
              All Products ({suggestions.length})
            </Text>
          </Pressable>
        </View>

        {stats.litertCount === 0 ? (
          <View style={styles.demoCard}>
            <Text style={styles.demoText}>
              Items with 14+ days of sales automatically switch from WMA to the
              on-device LiteRT model.
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.demoBtn,
                pressed && styles.pressed,
              ]}
              disabled={seedingDemo}
              onPress={() => {
                handleLoadDemoHistory().catch(() => {});
              }}
            >
              <Text style={styles.demoBtnText}>
                {seedingDemo
                  ? 'Generating Local Sales…'
                  : 'Load 21-Day Demo Sales'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {banner ? (
          <Pressable
            style={styles.banner}
            onPress={() => setBanner(null)}
          >
            <Text style={styles.bannerText}>{banner}</Text>
            <Text style={styles.bannerOk}>OK</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={visibleSuggestions}
        keyExtractor={(item) => item.product_id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isRestocking = restockingId === item.product_id;
          const peakLabel =
            item.peak_day_of_week !== null
              ? DAY_OF_WEEK_LABELS[item.peak_day_of_week]
              : '—';

          return (
            <View
              style={[
                styles.card,
                item.urgency === 'CRITICAL' && styles.cardCritical,
                item.urgency === 'HIGH' && styles.cardHigh,
              ]}
            >
              <View style={styles.cardTopRow}>
                <View
                  style={[
                    styles.urgencyPill,
                    item.urgency === 'CRITICAL'
                      ? styles.urgencyCritical
                      : item.urgency === 'HIGH'
                        ? styles.urgencyHigh
                        : item.urgency === 'MEDIUM'
                          ? styles.urgencyMedium
                          : styles.urgencyOk,
                  ]}
                >
                  <Text
                    style={[
                      styles.urgencyText,
                      item.urgency === 'CRITICAL'
                        ? styles.urgencyTextCritical
                        : item.urgency === 'HIGH'
                          ? styles.urgencyTextHigh
                          : item.urgency === 'MEDIUM'
                            ? styles.urgencyTextMedium
                            : styles.urgencyTextOk,
                    ]}
                  >
                    {URGENCY_LABELS[item.urgency]}
                  </Text>
                </View>

                <View
                  style={[
                    styles.modelPill,
                    item.model_source === 'LITERT'
                      ? styles.modelLiteRt
                      : styles.modelWma,
                  ]}
                >
                  <Text
                    style={[
                      styles.modelText,
                      item.model_source === 'LITERT'
                        ? styles.modelTextLiteRt
                        : styles.modelTextWma,
                    ]}
                  >
                    {item.model_source === 'LITERT'
                      ? `LiteRT (${item.history_days}d)`
                      : `WMA (${item.history_days}d)`}
                  </Text>
                </View>
              </View>

              <Text style={styles.productName}>{item.product_name}</Text>
              <Text style={styles.velocityMeta}>
                7d: {item.avg_daily_7d}/day • 14d: {item.avg_daily_14d}/day •
                30d: {item.avg_daily_30d}/day • Peak: {peakLabel}
              </Text>

              <View style={styles.metricsGrid}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Current Stock</Text>
                  <Text style={styles.metricValue}>
                    {item.current_stock} pcs
                  </Text>
                  <Text style={styles.metricHint}>
                    {item.days_of_stock_left !== null
                      ? `~${item.days_of_stock_left}d cover`
                      : `Alert ≤ ${item.low_stock_threshold}`}
                  </Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>7-Day Demand</Text>
                  <Text style={styles.metricValue}>
                    {item.predicted_7d_demand.toFixed(1)} pcs
                  </Text>
                  <Text style={styles.metricHint}>Next 7 days</Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Rec. Restock</Text>
                  <Text style={[styles.metricValue, styles.recQtyValue]}>
                    +{item.recommended_restock_qty} pcs
                  </Text>
                  <Text style={styles.metricHint}>+20% buffer</Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Est. Cost</Text>
                  <Text style={[styles.metricValue, styles.costValue]}>
                    {formatPeso(item.estimated_restock_cost)}
                  </Text>
                  <Text style={styles.metricHint}>
                    @ {formatPeso(item.cost_price)}
                  </Text>
                </View>
              </View>

              {item.recommended_restock_qty > 0 ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.restockBtn,
                    isRestocking && styles.restockBtnDisabled,
                    pressed && !isRestocking && styles.pressed,
                  ]}
                  disabled={isRestocking}
                  onPress={() => {
                    handleMarkAsRestocked(item).catch(() => {});
                  }}
                >
                  <Text style={styles.restockBtnText}>
                    {isRestocking
                      ? 'Logging Stock Delta…'
                      : `Mark as Restocked (+${item.recommended_restock_qty} pcs • ${formatPeso(item.estimated_restock_cost)})`}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.stockedNote}>
                  <Text style={styles.stockedNoteText}>
                    Stock covers predicted 7-day demand.
                  </Text>
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>All caught up!</Text>
            <Text style={styles.emptyText}>
              Every product currently covers its predicted 7-day demand. Switch
              to &quot;All Products&quot; to view full forecast metrics.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  summaryPanel: {
    backgroundColor: DARK_THEME.surface,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
    gap: 8,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  kpiCostCard: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderColor: DARK_THEME.accentBorder,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
    letterSpacing: 0.4,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '900',
    color: DARK_THEME.textPrimary,
    marginTop: 2,
  },
  kpiCostValue: {
    fontSize: 18,
    fontWeight: '900',
    color: DARK_THEME.accentBright,
    marginTop: 2,
  },
  engineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  engineInfo: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  refreshBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    paddingHorizontal: 14,
    minHeight: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
  },
  filterChipTextActive: {
    color: DARK_THEME.textPrimary,
  },
  demoCard: {
    backgroundColor: DARK_THEME.infoBg,
    borderWidth: 1,
    borderColor: DARK_THEME.infoBorder,
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  demoText: {
    fontSize: 12,
    color: DARK_THEME.textPrimary,
    fontWeight: '600',
    lineHeight: 17,
  },
  demoBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    borderRadius: 8,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.okText,
  },
  bannerOk: {
    fontSize: 12,
    fontWeight: '900',
    color: DARK_THEME.okText,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 8,
  },
  cardCritical: {
    borderColor: DARK_THEME.dangerBorder,
  },
  cardHigh: {
    borderColor: DARK_THEME.warnBorder,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  urgencyPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  urgencyCritical: {
    backgroundColor: DARK_THEME.dangerBg,
    borderColor: DARK_THEME.dangerBorder,
  },
  urgencyHigh: {
    backgroundColor: DARK_THEME.warnBg,
    borderColor: DARK_THEME.warnBorder,
  },
  urgencyMedium: {
    backgroundColor: DARK_THEME.infoBg,
    borderColor: DARK_THEME.infoBorder,
  },
  urgencyOk: {
    backgroundColor: DARK_THEME.okBg,
    borderColor: DARK_THEME.okBorder,
  },
  urgencyText: {
    fontSize: 10,
    fontWeight: '900',
  },
  urgencyTextCritical: {
    color: DARK_THEME.dangerText,
  },
  urgencyTextHigh: {
    color: DARK_THEME.warnText,
  },
  urgencyTextMedium: {
    color: DARK_THEME.infoText,
  },
  urgencyTextOk: {
    color: DARK_THEME.okText,
  },
  modelPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  modelLiteRt: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderColor: DARK_THEME.accentBorder,
  },
  modelWma: {
    backgroundColor: DARK_THEME.surfaceElevated,
    borderColor: DARK_THEME.border,
  },
  modelText: {
    fontSize: 10,
    fontWeight: '800',
  },
  modelTextLiteRt: {
    color: DARK_THEME.accentBright,
  },
  modelTextWma: {
    color: DARK_THEME.textSecondary,
  },
  productName: {
    fontSize: 16,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  velocityMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: DARK_THEME.textSecondary,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  metricCell: {
    width: '48%',
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 9,
    padding: 9,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '900',
    color: DARK_THEME.textPrimary,
    marginTop: 2,
  },
  recQtyValue: {
    color: DARK_THEME.accentBright,
  },
  costValue: {
    color: DARK_THEME.okText,
  },
  metricHint: {
    fontSize: 10,
    color: DARK_THEME.textMuted,
    marginTop: 1,
  },
  restockBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    minHeight: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginTop: 2,
  },
  restockBtnDisabled: {
    backgroundColor: DARK_THEME.surfaceElevated,
  },
  restockBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  stockedNote: {
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  stockedNoteText: {
    fontSize: 12,
    fontWeight: '700',
    color: DARK_THEME.okText,
  },
  pressed: {
    opacity: 0.85,
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
});
