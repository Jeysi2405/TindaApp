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
import { AnimatedPop, FadeSlideIn, ScalePressable } from '../components';
import {
  DAY_OF_WEEK_LABELS,
  formatPeso,
  listCachedRestockSuggestions,
  markSuggestionAsRestocked,
  refreshDemandForecasts,
  roundCurrency,
} from '../services';
import {
  androidLiteRtBackend,
  triggerImmediateBackgroundForecastAsync,
} from '../services/nativeLiteRtBridge';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import { FONTS } from '../theme/typography';
import type { RestockSuggestion, RestockUrgency } from '../types/models';
import { hapticError, hapticSuccess } from '../utils/haptics';

export interface RestockScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
}

const URGENCY_LABELS: Record<RestockUrgency, string> = {
  CRITICAL: 'BUY NOW',
  HIGH: 'LOW',
  MEDIUM: 'SOON',
  OK: 'OK',
};

export function RestockScreen({
  refreshSignal,
  onDataMutated,
}: RestockScreenProps) {
  const db = useSQLiteContext();
  const [suggestions, setSuggestions] = useState<RestockSuggestion[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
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

    for (const s of suggestions) {
      if (s.recommended_restock_qty > 0) {
        itemsNeedingRestock += 1;
        totalRestockCost = roundCurrency(
          totalRestockCost + s.estimated_restock_cost
        );
      }
    }

    return { itemsNeedingRestock, totalRestockCost };
  }, [suggestions]);

  const visibleSuggestions = useMemo(() => {
    if (showAll) return suggestions;
    return suggestions.filter((s) => s.recommended_restock_qty > 0);
  }, [suggestions, showAll]);

  const handleRefresh = useCallback(async () => {
    setRecalculating(true);
    try {
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      setSuggestions(fresh.suggestions);
      triggerImmediateBackgroundForecastAsync().catch(() => {});
      hapticSuccess();
      setBanner('Restock list updated.');
    } catch (err) {
      hapticError();
      Alert.alert(
        'Could Not Update',
        err instanceof Error ? err.message : 'Try again.'
      );
    } finally {
      setRecalculating(false);
    }
  }, [db]);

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
        hapticSuccess();
        setBanner(
          `Added +${item.recommended_restock_qty} ${item.product_name} · Now ${res.updatedStock} left`
        );
      } catch (err) {
        hapticError();
        Alert.alert(
          'Could Not Save',
          err instanceof Error ? err.message : 'Try again.'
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
            <Text style={styles.kpiLabel}>NEED STOCK</Text>
            <AnimatedPop triggerKey={stats.itemsNeedingRestock} peakScale={1.12}>
              <Text style={styles.kpiValue}>
                {stats.itemsNeedingRestock}{' '}
                {stats.itemsNeedingRestock === 1 ? 'item' : 'items'}
              </Text>
            </AnimatedPop>
          </View>
          <View style={[styles.kpiCard, styles.kpiCostCard]}>
            <Text style={styles.kpiLabel}>BUY COST</Text>
            <AnimatedPop triggerKey={stats.totalRestockCost} peakScale={1.08}>
              <Text style={styles.kpiCostValue}>
                {formatPeso(stats.totalRestockCost)}
              </Text>
            </AnimatedPop>
          </View>
        </View>

        <View style={styles.filterRow}>
          <ScalePressable
            scaleTo={0.96}
            haptic="select"
            style={styles.flexOne}
            contentStyle={[
              styles.filterChip,
              !showAll && styles.filterChipActive,
            ]}
            onPress={() => setShowAll(false)}
          >
            <Text
              style={[
                styles.filterChipText,
                !showAll && styles.filterChipTextActive,
              ]}
            >
              To Buy ({stats.itemsNeedingRestock})
            </Text>
          </ScalePressable>
          <ScalePressable
            scaleTo={0.96}
            haptic="select"
            style={styles.flexOne}
            contentStyle={[
              styles.filterChip,
              showAll && styles.filterChipActive,
            ]}
            onPress={() => setShowAll(true)}
          >
            <Text
              style={[
                styles.filterChipText,
                showAll && styles.filterChipTextActive,
              ]}
            >
              All Items ({suggestions.length})
            </Text>
          </ScalePressable>
          <ScalePressable
            scaleTo={0.94}
            haptic="tap"
            contentStyle={styles.refreshBtn}
            disabled={recalculating}
            onPress={() => {
              handleRefresh().catch(() => {});
            }}
          >
            {recalculating ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : (
              <Text style={styles.refreshBtnText}>Refresh</Text>
            )}
          </ScalePressable>
        </View>

        {banner ? (
          <FadeSlideIn offsetY={-6} duration={160}>
            <Pressable style={styles.banner} onPress={() => setBanner(null)}>
              <Text style={styles.bannerText}>{banner}</Text>
              <Text style={styles.bannerOk}>OK</Text>
            </Pressable>
          </FadeSlideIn>
        ) : null}
      </View>

      <FlatList
        data={visibleSuggestions}
        keyExtractor={(item) => item.product_id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => {
          const isRestocking = restockingId === item.product_id;
          const peakLabel =
            item.peak_day_of_week !== null
              ? DAY_OF_WEEK_LABELS[item.peak_day_of_week]
              : null;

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

                <Text style={styles.velocityMeta}>
                  ~{item.avg_daily_7d}/day
                  {peakLabel ? ` · Busy ${peakLabel}` : ''}
                </Text>
              </View>

              <Text style={styles.productName}>{item.product_name}</Text>

              <View style={styles.metricsGrid}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Left</Text>
                  <Text style={styles.metricValue}>
                    {item.current_stock} pcs
                  </Text>
                  <Text style={styles.metricHint}>
                    {item.days_of_stock_left !== null
                      ? `~${item.days_of_stock_left} days left`
                      : `Low at ${item.low_stock_threshold}`}
                  </Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>7-Day Need</Text>
                  <Text style={styles.metricValue}>
                    {item.predicted_7d_demand.toFixed(1)} pcs
                  </Text>
                  <Text style={styles.metricHint}>Next 7 days</Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Buy</Text>
                  <Text style={[styles.metricValue, styles.recQtyValue]}>
                    +{item.recommended_restock_qty} pcs
                  </Text>
                  <Text style={styles.metricHint}>Extra included</Text>
                </View>

                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Cost</Text>
                  <Text style={[styles.metricValue, styles.costValue]}>
                    {formatPeso(item.estimated_restock_cost)}
                  </Text>
                  <Text style={styles.metricHint}>
                    {formatPeso(item.cost_price)} each
                  </Text>
                </View>
              </View>

              {item.recommended_restock_qty > 0 ? (
                <ScalePressable
                  scaleTo={0.97}
                  haptic="medium"
                  contentStyle={[
                    styles.restockBtn,
                    isRestocking && styles.restockBtnDisabled,
                  ]}
                  disabled={isRestocking}
                  onPress={() => {
                    handleMarkAsRestocked(item).catch(() => {});
                  }}
                >
                  <Text style={styles.restockBtnText}>
                    {isRestocking
                      ? 'Saving...'
                      : `Add +${item.recommended_restock_qty} Stock · ${formatPeso(item.estimated_restock_cost)}`}
                  </Text>
                </ScalePressable>
              ) : (
                <View style={styles.stockedNote}>
                  <Text style={styles.stockedNoteText}>
                    Enough stock for 7 days.
                  </Text>
                </View>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>All good!</Text>
            <Text style={styles.emptyText}>
              Nothing needs restock right now.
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
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  kpiCostCard: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderColor: DARK_THEME.accentBorder,
  },
  kpiLabel: {
    fontSize: 10,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
    marginTop: 2,
  },
  kpiCostValue: {
    fontSize: 17,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.accentBright,
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  flexOne: {
    flex: 1,
  },
  filterChip: {
    minHeight: 38,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  filterChipActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accent,
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },
  refreshBtn: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    paddingHorizontal: 13,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnText: {
    color: DARK_THEME.accentBright,
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.okText,
  },
  bannerOk: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.okText,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    gap: 9,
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
    fontFamily: FONTS.extraBold,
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
  productName: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  velocityMeta: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textSecondary,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricCell: {
    width: '48%',
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  metricLabel: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  metricValue: {
    fontSize: 14,
    fontFamily: FONTS.extraBold,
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
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
    marginTop: 1,
  },
  restockBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    minHeight: 46,
    borderRadius: 12,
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
    fontFamily: FONTS.bold,
  },
  stockedNote: {
    backgroundColor: DARK_THEME.okBg,
    borderWidth: 1,
    borderColor: DARK_THEME.okBorder,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  stockedNoteText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.okText,
  },
  emptyBox: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textSecondary,
    textAlign: 'center',
  },
});
