import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product, StockMovementReason } from '../types/models';
import { hapticError, hapticSelect } from '../utils/haptics';
import {
  BottomSheet,
  SheetDivider,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';
import { AnimatedPop, ScalePressable, ShakeView } from './Motion';

export interface StockDeltaModalProps {
  visible: boolean;
  product: Product | null;
  initialReason: Exclude<StockMovementReason, 'SALE'>;
  onClose: () => void;
  onApplyDelta: (
    productId: string,
    deltaQuantity: number,
    reason: Exclude<StockMovementReason, 'SALE'>
  ) => Promise<void>;
}

const RESTOCK_PRESETS = [5, 10, 12, 24] as const;
const ADJUST_PRESETS = [-5, -1, 1, 5] as const;

export function StockDeltaModal({
  visible,
  product,
  initialReason,
  onClose,
  onApplyDelta,
}: StockDeltaModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [reason, setReason] =
    useState<Exclude<StockMovementReason, 'SALE'>>(initialReason);
  const [deltaText, setDeltaText] = useState(
    initialReason === 'RESTOCK' ? '10' : '-1'
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  if (!product) {
    return null;
  }

  const parsedDelta = Number.parseInt(deltaText, 10);
  const isValidDelta =
    Number.isInteger(parsedDelta) &&
    parsedDelta !== 0 &&
    (reason !== 'RESTOCK' || parsedDelta > 0);
  const projectedStock = isValidDelta
    ? product.current_stock + parsedDelta
    : product.current_stock;

  const handleApply = async () => {
    if (!isValidDelta) {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage(
        reason === 'RESTOCK'
          ? 'Enter a number above 0.'
          : 'Enter a non-zero number like -2 or 3.'
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onApplyDelta(product.id, parsedDelta, reason);
      onClose();
    } catch (err) {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update stock.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="Update Stock"
      dismissible={!submitting}
      onClose={onClose}
      footer={
        <>
          <SheetPrimaryButton
            label="Save"
            disabled={!isValidDelta}
            loading={submitting}
            onPress={() => {
              handleApply().catch(() => {});
            }}
          />
          <SheetQuietButton
            label="Cancel"
            disabled={submitting}
            onPress={onClose}
          />
        </>
      }
    >
      <ShakeView shakeKey={shakeKey} style={styles.body}>
        {/* Flat item header with live stock transition */}
        <View style={styles.itemSummary}>
          <Text style={styles.productName} numberOfLines={2}>
            {product.name}
          </Text>
          <View style={styles.stockTransition}>
            <Text style={styles.stockLabel}>
              Now <Text style={styles.stockCount}>{product.current_stock}</Text>
            </Text>
            <Text style={styles.arrow}>→</Text>
            <AnimatedPop triggerKey={projectedStock} peakScale={1.1}>
              <Text style={styles.stockLabel}>
                New{' '}
                <Text
                  style={[
                    styles.stockCount,
                    styles.stockCountAccent,
                    projectedStock < 0 && styles.stockCountNegative,
                  ]}
                >
                  {projectedStock}
                </Text>
              </Text>
            </AnimatedPop>
          </View>
        </View>

        <SheetDivider />

        {/* Flat 2-way mode segmented toggle */}
        <View style={styles.modeTrack}>
          <Pressable
            style={[
              styles.modeTab,
              reason === 'RESTOCK' && styles.modeTabActive,
            ]}
            onPress={() => {
              hapticSelect();
              setReason('RESTOCK');
              setDeltaText('10');
              setErrorMessage(null);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: reason === 'RESTOCK' }}
          >
            <Text
              style={[
                styles.modeText,
                reason === 'RESTOCK' && styles.modeTextActive,
              ]}
            >
              Add Stock
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.modeTab,
              reason === 'ADJUSTMENT' && styles.modeTabActive,
            ]}
            onPress={() => {
              hapticSelect();
              setReason('ADJUSTMENT');
              setDeltaText('-1');
              setErrorMessage(null);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: reason === 'ADJUSTMENT' }}
          >
            <Text
              style={[
                styles.modeText,
                reason === 'ADJUSTMENT' && styles.modeTextActive,
              ]}
            >
              Fix Count
            </Text>
          </Pressable>
        </View>

        {/* Clean filled numeric input */}
        <View style={styles.field}>
          <Text style={styles.label}>Quantity</Text>
          <TextInput
            style={styles.input}
            keyboardType={
              reason === 'RESTOCK' ? 'number-pad' : 'numbers-and-punctuation'
            }
            value={deltaText}
            onChangeText={(text) => {
              setDeltaText(text);
              setErrorMessage(null);
            }}
            placeholder={reason === 'RESTOCK' ? '10' : '-1'}
            placeholderTextColor={theme.textMuted}
          />
        </View>

        {/* Compact flat quick presets */}
        <View style={styles.presetsRow}>
          {(reason === 'RESTOCK' ? RESTOCK_PRESETS : ADJUST_PRESETS).map(
            (preset) => (
              <ScalePressable
                key={preset}
                scaleTo={0.94}
                haptic="select"
                style={styles.flexOne}
                contentStyle={styles.presetChip}
                onPress={() => {
                  setDeltaText(String(preset));
                  setErrorMessage(null);
                }}
              >
                <Text style={styles.presetText}>
                  {preset > 0 ? `+${preset}` : `${preset}`}
                </Text>
              </ScalePressable>
            )
          )}
        </View>

        {errorMessage ? (
          <Text style={styles.errorText}>{errorMessage}</Text>
        ) : null}
      </ShakeView>
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    flexOne: {
      flex: 1,
    },
    body: {
      gap: 14,
      paddingBottom: 4,
    },
    itemSummary: {
      gap: 6,
    },
    productName: {
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    stockTransition: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    stockLabel: {
      fontSize: 13.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    arrow: {
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: theme.textMuted,
    },
    stockCount: {
      fontSize: 16,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    stockCountAccent: {
      color: theme.sheetAccent,
    },
    stockCountNegative: {
      color: theme.dangerText,
    },
    modeTrack: {
      flexDirection: 'row',
      backgroundColor: theme.sheetInputBg,
      borderRadius: 12,
      padding: 3,
      gap: 3,
    },
    modeTab: {
      flex: 1,
      minHeight: 42,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeTabActive: {
      backgroundColor: theme.sheetSurface,
    },
    modeText: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    modeTextActive: {
      color: theme.textPrimary,
      fontFamily: FONTS.bold,
    },
    field: {
      gap: 6,
    },
    label: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    input: {
      backgroundColor: theme.sheetInputBg,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 52,
      fontSize: 20,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    presetsRow: {
      flexDirection: 'row',
      gap: 8,
    },
    presetChip: {
      minHeight: 40,
      borderRadius: 10,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetText: {
      fontSize: 13.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
  });
}
