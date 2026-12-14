import React, { useMemo, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Product, StockMovementReason } from '../types/models';
import { hapticError } from '../utils/haptics';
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
          : 'Enter a number like -2 or +3.'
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
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <ShakeView shakeKey={shakeKey} style={styles.card}>
          <Text style={styles.title}>Update Stock</Text>
          <View style={styles.metaBlock}>
            <Text style={styles.productName}>{product.name}</Text>
            <Text style={styles.productMeta}>
              Low alert at {product.low_stock_threshold}
              {product.barcode ? ` · Barcode ${product.barcode}` : ''}
            </Text>
          </View>

          <View style={styles.modeRow}>
            <ScalePressable
              scaleTo={0.96}
              haptic="select"
              style={styles.flexOne}
              contentStyle={[
                styles.modeBtn,
                reason === 'RESTOCK' && styles.modeBtnActive,
              ]}
              onPress={() => {
                setReason('RESTOCK');
                setDeltaText('10');
                setErrorMessage(null);
              }}
            >
              <Text
                style={[
                  styles.modeText,
                  reason === 'RESTOCK' && styles.modeTextActive,
                ]}
              >
                Add Stock
              </Text>
            </ScalePressable>
            <ScalePressable
              scaleTo={0.96}
              haptic="select"
              style={styles.flexOne}
              contentStyle={[
                styles.modeBtn,
                reason === 'ADJUSTMENT' && styles.modeBtnActive,
              ]}
              onPress={() => {
                setReason('ADJUSTMENT');
                setDeltaText('-1');
                setErrorMessage(null);
              }}
            >
              <Text
                style={[
                  styles.modeText,
                  reason === 'ADJUSTMENT' && styles.modeTextActive,
                ]}
              >
                Fix Count
              </Text>
            </ScalePressable>
          </View>

          <Text style={styles.label}>How many?</Text>
          <TextInput
            style={styles.input}
            keyboardType="numbers-and-punctuation"
            value={deltaText}
            onChangeText={(text) => {
              setDeltaText(text);
              setErrorMessage(null);
            }}
            placeholder={reason === 'RESTOCK' ? '10' : '-1'}
            placeholderTextColor={theme.textMuted}
          />

          <View style={styles.presetsRow}>
            {(reason === 'RESTOCK' ? RESTOCK_PRESETS : ADJUST_PRESETS).map(
              (preset) => (
                <ScalePressable
                  key={preset}
                  scaleTo={0.93}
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

          <View style={styles.previewBox}>
            <Text style={styles.previewText}>
              Now: <Text style={styles.bold}>{product.current_stock}</Text>
            </Text>
            <Text style={styles.previewArrow}>→</Text>
            <AnimatedPop triggerKey={projectedStock} peakScale={1.12}>
              <Text style={styles.previewText}>
                New:{' '}
                <Text
                  style={[
                    styles.bold,
                    projectedStock < 0 && styles.negativePreview,
                  ]}
                >
                  {projectedStock}
                </Text>
              </Text>
            </AnimatedPop>
          </View>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}

          <View style={styles.actions}>
            <ScalePressable
              scaleTo={0.96}
              haptic="tap"
              style={styles.flexOne}
              contentStyle={styles.cancelBtn}
              onPress={onClose}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </ScalePressable>
            <ScalePressable
              scaleTo={0.96}
              haptic="medium"
              style={styles.flexOne}
              contentStyle={[
                styles.submitBtn,
                (!isValidDelta || submitting) && styles.submitBtnDisabled,
              ]}
              disabled={!isValidDelta || submitting}
              onPress={handleApply}
            >
              <Text style={styles.submitText}>
                {submitting ? 'Saving...' : 'Save'}
              </Text>
            </ScalePressable>
          </View>
        </ShakeView>
      </View>
    </Modal>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: theme.backdrop,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 18,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  metaBlock: {
    gap: 2,
  },
  productName: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: theme.textPrimary,
  },
  productMeta: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: theme.textMuted,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
  },
  modeBtnActive: {
    backgroundColor: theme.accentTranslucent,
    borderColor: theme.accent,
  },
  modeText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: theme.textSecondary,
  },
  modeTextActive: {
    color: theme.accentBright,
  },
  label: {
    fontSize: 12,
    color: theme.textSecondary,
    fontFamily: FONTS.semiBold,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surfaceSubtle,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
  },
  presetText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 13,
    borderRadius: 12,
  },
  previewText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: theme.textSecondary,
  },
  previewArrow: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: theme.accentBright,
  },
  bold: {
    fontFamily: FONTS.extraBold,
    color: theme.textPrimary,
  },
  negativePreview: {
    color: theme.dangerText,
  },
  errorText: {
    color: theme.dangerText,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONTS.semiBold,
    color: theme.textPrimary,
    fontSize: 14,
  },
  submitBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: theme.surfaceElevated,
    opacity: 0.6,
  },
  submitText: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontSize: 14,
  },
  });
}
