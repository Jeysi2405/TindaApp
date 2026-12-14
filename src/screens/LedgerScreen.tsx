import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ConfirmSheet,
  FadeSlideIn,
  FloatingToast,
  OfficialReceiptModal,
  ScalePressable,
  SlidingSegmentedControl,
  SpotlightTarget,
  triggerLayoutAnimation,
  type FloatingToastData,
  type OfficialReceiptData,
  type SegmentedOption,
} from '../components';
import { runWriteTransaction } from '../db/client';
import {
  applyStockDeltaInTransaction,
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
import { hapticError, hapticSelect, hapticSuccess } from '../utils/haptics';

export interface LedgerScreenProps {
  refreshSignal: number;
  onDataMutated?: () => void;
  onGoToPos?: () => void;
  onGoToStock?: () => void;
}

type LedgerSection = 'sales' | 'movements';

const REASON_LABELS: Record<StockMovementReason, string> = {
  SALE: 'Sold',
  RESTOCK: 'Added',
  ADJUSTMENT: 'Edited',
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

const RowDivider = React.memo(function RowDivider({
  styles,
}: {
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.dividerWrap}>
      <View style={styles.divider} />
    </View>
  );
});

const SaleRowItem = React.memo(function SaleRowItem({
  item,
  isFirst,
  isLast,
  chevronColor,
  styles,
  onSelect,
}: {
  item: SaleWithItems;
  isFirst: boolean;
  isLast: boolean;
  chevronColor: string;
  styles: ReturnType<typeof createStyles>;
  onSelect: (sale: SaleWithItems) => void;
}) {
  const totalUnits = item.items.reduce((sum, line) => sum + line.quantity, 0);
  const unitsLabel = totalUnits === 1 ? '1 item' : `${totalUnits} items`;
  const subLine =
    item.change_amount > 0
      ? `${unitsLabel} · Cash · Change ${formatPeso(item.change_amount)}`
      : `${unitsLabel} · Cash`;

  const rowView = (
    <Pressable
      style={({ pressed }) => [
        styles.groupRow,
        styles.saleRow,
        isFirst && styles.groupRowFirst,
        isLast && styles.groupRowLast,
        pressed && styles.rowPressed,
      ]}
      onPress={() => onSelect(item)}
      accessibilityRole="button"
      accessibilityLabel={`Sale ${formatPeso(item.total_amount)}, ${unitsLabel}`}
    >
      <View style={styles.saleMain}>
        <View style={styles.saleTopLine}>
          <Text style={styles.saleTotal}>{formatPeso(item.total_amount)}</Text>
          <Text style={styles.metaText}>{formatShortTime(item.created_at)}</Text>
        </View>
        <View style={styles.saleBottomLine}>
          <Text style={styles.saleSummary} numberOfLines={1}>
            {subLine}
          </Text>
          <MaterialCommunityIcons
            name="chevron-right"
            size={19}
            color={chevronColor}
          />
        </View>
      </View>
    </Pressable>
  );

  return isFirst ? (
    <SpotlightTarget id="sales-first-row">{rowView}</SpotlightTarget>
  ) : (
    rowView
  );
});

const MovementRowItem = React.memo(function MovementRowItem({
  item,
  isFirst,
  isLast,
  styles,
}: {
  item: StockMovementWithProduct;
  isFirst: boolean;
  isLast: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  const positive = item.delta_quantity > 0;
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
        <Text style={styles.movementName} numberOfLines={1}>
          {item.product_name}
        </Text>
        <Text style={styles.metaText}>
          {REASON_LABELS[item.reason]} · {formatShortTime(item.created_at)}
        </Text>
      </View>

      <Text
        style={[
          styles.deltaText,
          positive ? styles.deltaTextPositive : styles.deltaTextNegative,
        ]}
      >
        {positive ? `+${item.delta_quantity}` : `${item.delta_quantity}`}
      </Text>
    </View>
  );
});

export function LedgerScreen({
  refreshSignal,
  onDataMutated,
  onGoToPos,
  onGoToStock,
}: LedgerScreenProps) {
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
  const [selectedSale, setSelectedSale] = useState<SaleWithItems | null>(null);
  const [saleToCancel, setSaleToCancel] = useState<SaleWithItems | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [toast, setToast] = useState<FloatingToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, tone: 'ok' | 'error' = 'ok') => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3200);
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

  const handleConfirmCancelSale = useCallback(async () => {
    if (!saleToCancel || cancelling) return;
    setCancelling(true);
    try {
      const now = new Date().toISOString();
      await runWriteTransaction(db, async (txn) => {
        for (const line of saleToCancel.items) {
          await applyStockDeltaInTransaction(txn, {
            productId: line.product_id,
            deltaQuantity: line.quantity,
            reason: 'ADJUSTMENT',
            timestamp: now,
          });
        }
        await txn.runAsync('DELETE FROM sales WHERE id = ?', saleToCancel.id);
      });

      const [today, recentSales, recentMovements] = await Promise.all([
        getTodaySalesSummary(db),
        listRecentSales(db, 30),
        listStockMovements(db, 60),
      ]);

      triggerLayoutAnimation(170);
      setSummary(today);
      setSales(recentSales);
      setMovements(recentMovements);
      setSaleToCancel(null);
      setSelectedSale(null);
      onDataMutated?.();
      hapticSuccess();
      showToast('Sale cancelled · Stock restored', 'ok');
    } catch (err) {
      hapticError();
      setSaleToCancel(null);
      showToast(
        err instanceof Error ? err.message : 'Could not cancel sale.',
        'error'
      );
    } finally {
      setCancelling(false);
    }
  }, [cancelling, db, onDataMutated, saleToCancel, showToast]);

  const sectionOptions = useMemo<readonly SegmentedOption<LedgerSection>[]>(
    () => [
      { key: 'sales', label: `Sales (${sales.length})` },
      { key: 'movements', label: `History (${movements.length})` },
    ],
    [movements.length, sales.length]
  );

  const activeReceipt = useMemo<OfficialReceiptData | null>(() => {
    if (!selectedSale) return null;
    return {
      sale: selectedSale,
      paymentMethod: 'CASH',
      items: selectedSale.items.map((line) => ({
        productId: line.product_id,
        productName: line.product_name,
        quantity: line.quantity,
        unitPrice: line.price_at_sale,
      })),
    };
  }, [selectedSale]);

  const cancelItemCount = useMemo(() => {
    if (!saleToCancel) return 0;
    return saleToCancel.items.reduce((sum, l) => sum + l.quantity, 0);
  }, [saleToCancel]);

  const handleSelectSale = useCallback((sale: SaleWithItems) => {
    hapticSelect();
    setSelectedSale(sale);
  }, []);

  const renderSeparator = useCallback(
    () => <RowDivider styles={styles} />,
    [styles]
  );

  const saleKeyExtractor = useCallback((item: SaleWithItems) => item.id, []);
  const movementKeyExtractor = useCallback(
    (item: StockMovementWithProduct) => item.id,
    []
  );

  const renderSaleItem = useCallback(
    ({ item, index }: { item: SaleWithItems; index: number }) => (
      <SaleRowItem
        item={item}
        isFirst={index === 0}
        isLast={index === sales.length - 1}
        chevronColor={theme.textMuted}
        styles={styles}
        onSelect={handleSelectSale}
      />
    ),
    [handleSelectSale, sales.length, styles, theme.textMuted]
  );

  const renderMovementItem = useCallback(
    ({ item, index }: { item: StockMovementWithProduct; index: number }) => (
      <MovementRowItem
        item={item}
        isFirst={index === 0}
        isLast={index === movements.length - 1}
        styles={styles}
      />
    ),
    [movements.length, styles]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        {/* Unified horizontal summary bar (Gestalt) */}
        <SpotlightTarget id="sales-summary">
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
                {summary.salesCount}{' '}
                {summary.salesCount === 1 ? 'sale' : 'sales'} ·{' '}
                {summary.totalUnitsSold} items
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
                Today
              </Text>
            </View>
          </View>
        </SpotlightTarget>

        {/* Smooth 60fps sliding segmented tab bar */}
        <SpotlightTarget id="sales-tabs">
          <SlidingSegmentedControl
            options={sectionOptions}
            selectedKey={section}
            onSelect={setSection}
          />
        </SpotlightTarget>
      </View>

      <FadeSlideIn
        key={section}
        style={styles.flexOne}
        startOpacity={0.72}
        offsetY={3}
        duration={135}
      >
        {section === 'sales' ? (
          <FlatList
            data={sales}
            keyExtractor={saleKeyExtractor}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={Platform.OS === 'android'}
            initialNumToRender={14}
            maxToRenderPerBatch={10}
            windowSize={7}
            updateCellsBatchingPeriod={30}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={renderSeparator}
            renderItem={renderSaleItem}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No sales yet.</Text>
                <Text style={styles.emptyText}>
                  Complete a sale in POS to see receipts here.
                </Text>
                {onGoToPos ? (
                  <SpotlightTarget
                    id="sales-empty-cta"
                    style={styles.emptyCtaWrap}
                  >
                    <ScalePressable
                      scaleTo={0.96}
                      haptic="tap"
                      contentStyle={styles.emptyCtaBtn}
                      onPress={onGoToPos}
                      accessibilityRole="button"
                      accessibilityLabel="Go to POS"
                    >
                      <Text style={styles.emptyCtaText}>Go to POS</Text>
                    </ScalePressable>
                  </SpotlightTarget>
                ) : null}
              </View>
            }
          />
        ) : (
          <FlatList
            data={movements}
            keyExtractor={movementKeyExtractor}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={Platform.OS === 'android'}
            initialNumToRender={16}
            maxToRenderPerBatch={12}
            windowSize={7}
            updateCellsBatchingPeriod={30}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={renderSeparator}
            renderItem={renderMovementItem}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No history yet.</Text>
                <Text style={styles.emptyText}>
                  Stock changes and sales will appear here.
                </Text>
                {onGoToStock ? (
                  <ScalePressable
                    scaleTo={0.96}
                    haptic="tap"
                    style={styles.emptyCtaWrap}
                    contentStyle={styles.emptyCtaBtn}
                    onPress={onGoToStock}
                    accessibilityRole="button"
                    accessibilityLabel="Go to Stock"
                  >
                    <Text style={styles.emptyCtaText}>Go to Stock</Text>
                  </ScalePressable>
                ) : null}
              </View>
            }
          />
        )}
      </FadeSlideIn>

      {/* Full itemized Receipt sheet for any tapped sale */}
      <OfficialReceiptModal
        visible={selectedSale !== null}
        receipt={activeReceipt}
        primaryLabel="Done"
        onNewOrder={() => setSelectedSale(null)}
        onCancelSale={() => {
          if (selectedSale) {
            const target = selectedSale;
            setSelectedSale(null);
            setSaleToCancel(target);
          }
        }}
      />

      {/* Cancel Sale confirmation sheet */}
      <ConfirmSheet
        visible={saleToCancel !== null}
        title="Cancel Sale?"
        message={`Adds back ${cancelItemCount} ${cancelItemCount === 1 ? 'item' : 'items'} to stock and removes this sale.`}
        confirmLabel="Cancel Sale"
        destructive
        loading={cancelling}
        onCancel={() => setSaleToCancel(null)}
        onConfirm={() => {
          handleConfirmCancelSale().catch(() => {});
        }}
      />

      <FloatingToast toast={toast} onDismiss={() => setToast(null)} />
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
      flex: 1.25,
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
    listContent: {
      paddingHorizontal: 12,
      paddingTop: 4,
      paddingBottom: FLOATING_TAB_CLEARANCE,
    },
    groupRow: {
      backgroundColor: theme.surface,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 14,
      paddingVertical: 13,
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
    rowPressed: {
      backgroundColor: theme.surfaceElevated,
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
    saleRow: {
      minHeight: 64,
      justifyContent: 'center',
    },
    saleMain: {
      gap: 4,
    },
    saleTopLine: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 10,
    },
    saleTotal: {
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    saleBottomLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    saleSummary: {
      flex: 1,
      fontSize: 12.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    metaText: {
      fontSize: 12,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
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
      paddingHorizontal: 24,
      alignItems: 'center',
      gap: 6,
    },
    emptyTitle: {
      color: theme.textPrimary,
      fontSize: 15,
      fontFamily: FONTS.bold,
      textAlign: 'center',
    },
    emptyText: {
      color: theme.textSecondary,
      fontSize: 13.5,
      fontFamily: FONTS.regular,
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
  });
}
