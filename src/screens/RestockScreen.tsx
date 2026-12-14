import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AnimatedPop,
  FloatingToast,
  ScalePressable,
  SlidingSegmentedControl,
  SpotlightTarget,
  triggerLayoutAnimation,
  type FloatingToastData,
  type SegmentedOption,
} from '../components';
import {
  applyStockDelta,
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
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { RestockSuggestion, RestockUrgency } from '../types/models';
import { hapticError, hapticSelect, hapticSuccess } from '../utils/haptics';

export interface RestockScreenProps {
  refreshSignal: number;
  manualRefreshNonce?: number;
  onRefreshingChange?: (refreshing: boolean) => void;
  onDataMutated: () => void;
  onGoToAddItem?: () => void;
}

interface ToastState {
  id: number;
  text: string;
  undo?: {
    productId: string;
    productName: string;
    quantity: number;
  };
}

const URGENCY_LABELS: Record<RestockUrgency, string> = {
  CRITICAL: 'Buy Now',
  HIGH: 'Low',
  MEDIUM: 'Soon',
  OK: 'OK',
};

export function RestockScreen({
  refreshSignal,
  manualRefreshNonce = 0,
  onRefreshingChange,
  onDataMutated,
  onGoToAddItem,
}: RestockScreenProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [suggestions, setSuggestions] = useState<RestockSuggestion[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledNonceRef = useRef(manualRefreshNonce);

  const showToast = useCallback(
    (text: string, undo?: ToastState['undo'], durationMs = 4200) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, undo });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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
    onRefreshingChange?.(true);
    try {
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      setSuggestions(fresh.suggestions);
      triggerImmediateBackgroundForecastAsync().catch(() => {});
      hapticSuccess();
      showToast('Restock list updated', undefined, 2800);
    } catch (err) {
      hapticError();
      showToast(
        err instanceof Error ? err.message : 'Could not update restock list.',
        undefined,
        3200
      );
    } finally {
      setRecalculating(false);
      onRefreshingChange?.(false);
    }
  }, [db, onRefreshingChange, showToast]);

  // Trigger refresh when the top-right header refresh icon is tapped
  useEffect(() => {
    if (manualRefreshNonce !== lastHandledNonceRef.current) {
      lastHandledNonceRef.current = manualRefreshNonce;
      handleRefresh().catch(() => {});
    }
  }, [handleRefresh, manualRefreshNonce]);

  const handleMarkAsRestocked = useCallback(
    async (item: RestockSuggestion) => {
      const restockQty = Math.round(item.recommended_restock_qty);
      if (restockQty <= 0) return;
      setRestockingId(item.product_id);
      try {
        const res = await markSuggestionAsRestocked(
          db,
          item.product_id,
          restockQty
        );
        const updatedList = await listCachedRestockSuggestions(db);
        triggerLayoutAnimation(180);
        setSuggestions(updatedList);
        onDataMutated();
        hapticSuccess();
        showToast(
          `Restocked +${restockQty} ${item.product_name} (${res.updatedStock} left)`,
          {
            productId: item.product_id,
            productName: item.product_name,
            quantity: restockQty,
          }
        );
      } catch (err) {
        hapticError();
        showToast(
          err instanceof Error ? err.message : 'Could not save restock.',
          undefined,
          3200
        );
      } finally {
        setRestockingId(null);
      }
    },
    [db, onDataMutated, showToast]
  );

  const handleUndoRestock = useCallback(async () => {
    if (!toast?.undo || undoing) return;
    const { productId, productName, quantity } = toast.undo;
    setUndoing(true);
    try {
      await applyStockDelta(db, {
        productId,
        deltaQuantity: -quantity,
        reason: 'ADJUSTMENT',
      });
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      triggerLayoutAnimation(180);
      setSuggestions(fresh.suggestions);
      onDataMutated();
      hapticSelect();
      showToast(`Undid +${quantity} ${productName}`, undefined, 2500);
    } catch (err) {
      hapticError();
      showToast(
        err instanceof Error ? err.message : 'Could not undo restock.',
        undefined,
        3200
      );
    } finally {
      setUndoing(false);
    }
  }, [db, onDataMutated, showToast, toast, undoing]);

  const tabOptions = useMemo<readonly SegmentedOption<'buy' | 'all'>[]>(
    () => [
      { key: 'buy', label: `To Buy (${stats.itemsNeedingRestock})` },
      { key: 'all', label: `All (${suggestions.length})` },
    ],
    [stats.itemsNeedingRestock, suggestions.length]
  );

  const floatingToastData = useMemo<FloatingToastData | null>(() => {
    if (!toast) return null;
    return {
      id: toast.id,
      text: toast.text,
      tone: 'ok',
      actionLabel: toast.undo ? 'Undo' : undefined,
      actionLoading: undoing,
      onAction: toast.undo
        ? () => {
            handleUndoRestock().catch(() => {});
          }
        : undefined,
    };
  }, [handleUndoRestock, toast, undoing]);

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        {/* Unified horizontal summary bar (Gestalt) */}
        <SpotlightTarget id="restock-summary">
          <View style={styles.summaryStrip}>
            <View style={styles.summarySegment}>
              <Text style={styles.summaryLabel}>TO BUY</Text>
              <AnimatedPop
                triggerKey={stats.itemsNeedingRestock}
                peakScale={1.1}
              >
                <Text style={styles.summaryValue}>
                  {stats.itemsNeedingRestock}{' '}
                  {stats.itemsNeedingRestock === 1 ? 'item' : 'items'}
                </Text>
              </AnimatedPop>
            </View>

            <View style={styles.summaryDivider} />

            <View style={[styles.summarySegment, styles.summarySegmentWide]}>
              <Text style={styles.summaryLabel}>TOTAL COST</Text>
              <AnimatedPop triggerKey={stats.totalRestockCost} peakScale={1.06}>
                <Text
                  style={styles.summaryCostValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatPeso(stats.totalRestockCost)}
                </Text>
              </AnimatedPop>
            </View>
          </View>
        </SpotlightTarget>

        {/* Smooth 60fps sliding 2-option segmented control */}
        <SpotlightTarget id="restock-tabs">
          <SlidingSegmentedControl
            options={tabOptions}
            selectedKey={showAll ? 'all' : 'buy'}
            onSelect={(key) => {
              triggerLayoutAnimation(170);
              setShowAll(key === 'all');
            }}
          />
        </SpotlightTarget>
      </View>

      <FlatList
        data={visibleSuggestions}
        keyExtractor={(item) => item.product_id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={recalculating}
            onRefresh={() => {
              handleRefresh().catch(() => {});
            }}
            tintColor={theme.accentBright}
            colors={[theme.accent]}
            progressBackgroundColor={theme.surface}
          />
        }
        renderItem={({ item, index }) => {
          const isRestocking = restockingId === item.product_id;
          const roundedNeed = Math.round(item.predicted_7d_demand);
          const roundedDaily = Math.round(item.avg_daily_7d);
          const roundedRestockQty = Math.round(item.recommended_restock_qty);
          const isUrgent =
            item.urgency === 'CRITICAL' || item.urgency === 'HIGH';

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.productName} numberOfLines={2}>
                  {item.product_name}
                </Text>

                <View style={styles.urgencyInline}>
                  <Text
                    style={[
                      styles.urgencyLabel,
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
              </View>

              <Text style={styles.metricsLine}>
                {Math.round(item.current_stock)} left · Need {roundedNeed} · ~
                {roundedDaily}/day
              </Text>

              {roundedRestockQty > 0 ? (
                <View style={styles.actionRow}>
                  <View style={styles.buyInfo}>
                    <Text
                      style={[
                        styles.buyQty,
                        isUrgent && styles.buyQtyUrgent,
                      ]}
                    >
                      +{roundedRestockQty} pcs
                    </Text>
                    <Text style={styles.buyCost}>
                      · {formatPeso(item.estimated_restock_cost)}
                    </Text>
                  </View>

                  {index === 0 ? (
                    <SpotlightTarget id="restock-action">
                      <ScalePressable
                        scaleTo={0.96}
                        haptic="medium"
                        contentStyle={[
                          styles.restockPill,
                          isUrgent
                            ? styles.restockPillUrgent
                            : styles.restockPillStandard,
                          isRestocking && styles.restockPillDisabled,
                        ]}
                        disabled={isRestocking}
                        onPress={() => {
                          handleMarkAsRestocked(item).catch(() => {});
                        }}
                      >
                        {isRestocking ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.restockPillText}>Restock</Text>
                        )}
                      </ScalePressable>
                    </SpotlightTarget>
                  ) : (
                    <ScalePressable
                      scaleTo={0.96}
                      haptic="medium"
                      contentStyle={[
                        styles.restockPill,
                        isUrgent
                          ? styles.restockPillUrgent
                          : styles.restockPillStandard,
                        isRestocking && styles.restockPillDisabled,
                      ]}
                      disabled={isRestocking}
                      onPress={() => {
                        handleMarkAsRestocked(item).catch(() => {});
                      }}
                    >
                      {isRestocking ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.restockPillText}>Restock</Text>
                      )}
                    </ScalePressable>
                  )}
                </View>
              ) : (
                <Text style={styles.stockedNote}>
                  Enough stock for 7 days
                </Text>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>
              {suggestions.length === 0 ? 'No items yet.' : 'All stocked up.'}
            </Text>
            <Text style={styles.emptyText}>
              {suggestions.length === 0
                ? 'Add items in Stock to see restock tips.'
                : 'Nothing to buy right now.'}
            </Text>
            {suggestions.length === 0 && onGoToAddItem ? (
              <SpotlightTarget
                id="restock-empty-add"
                style={styles.emptyCtaWrap}
              >
                <ScalePressable
                  scaleTo={0.96}
                  haptic="tap"
                  contentStyle={styles.emptyCtaBtn}
                  onPress={onGoToAddItem}
                  accessibilityRole="button"
                  accessibilityLabel="Add Item"
                >
                  <Text style={styles.emptyCtaText}>+ Add Item</Text>
                </ScalePressable>
              </SpotlightTarget>
            ) : null}
          </View>
        }
      />

      {/* Sleek slide-up / fade-out floating toast above nav bar */}
      <FloatingToast
        toast={floatingToastData}
        onDismiss={() => setToast(null)}
      />
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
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
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  summarySegmentWide: {
    flex: 1.25,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: theme.border,
  },
  summaryLabel: {
    fontSize: 10,
    fontFamily: FONTS.semiBold,
    color: theme.textMuted,
    letterSpacing: 0.6,
  },
  summaryValue: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
    marginTop: 2,
  },
  summaryCostValue: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
    color: theme.brandOrange,
    marginTop: 2,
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
    gap: 9,
    paddingBottom: FLOATING_TAB_CLEARANCE,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 13,
    gap: 7,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  productName: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.semiBold,
    color: theme.textPrimary,
    lineHeight: 20,
  },
  urgencyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 3,
  },
  urgencyLabel: {
    fontSize: 11.5,
    fontFamily: FONTS.semiBold,
  },
  urgencyTextCritical: {
    color: theme.dangerText,
  },
  urgencyTextHigh: {
    color: theme.warnText,
  },
  urgencyTextMedium: {
    color: theme.infoText,
  },
  urgencyTextOk: {
    color: theme.okText,
  },
  metricsLine: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 4,
  },
  buyInfo: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    flexShrink: 1,
  },
  buyQty: {
    fontSize: 14.5,
    fontFamily: FONTS.bold,
    color: theme.accentBright,
  },
  buyQtyUrgent: {
    color: theme.dangerText,
  },
  buyCost: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: theme.textSecondary,
  },
  restockPill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restockPillUrgent: {
    backgroundColor: theme.dangerSolid,
  },
  restockPillStandard: {
    backgroundColor: theme.accentDeep,
  },
  restockPillDisabled: {
    backgroundColor: theme.surfaceElevated,
  },
  restockPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  stockedNote: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: theme.okText,
    marginTop: 2,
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
    color: theme.textPrimary,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    textAlign: 'center',
  },
  emptyCtaWrap: {
    marginTop: 10,
  },
  emptyCtaBtn: {
    backgroundColor: theme.sheetAccent,
    minHeight: 44,
    paddingHorizontal: 22,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: FLOATING_TAB_CLEARANCE - 8,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: theme.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 10,
    elevation: 10,
    shadowColor: theme.shadow,
    shadowOpacity: theme.isDark ? 0.5 : 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  toastText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    color: theme.textPrimary,
  },
  undoBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoBtnPressed: {
    backgroundColor: theme.accentTranslucent,
  },
  undoText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: theme.accentBright,
  },
  });
}
