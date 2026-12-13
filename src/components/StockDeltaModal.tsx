import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Product, StockMovementReason } from '../types/models';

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
  const [reason, setReason] =
    useState<Exclude<StockMovementReason, 'SALE'>>(initialReason);
  const [deltaText, setDeltaText] = useState(
    initialReason === 'RESTOCK' ? '10' : '-1'
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      setErrorMessage(
        reason === 'RESTOCK'
          ? 'Enter a positive whole number for restock.'
          : 'Enter a non-zero whole number (e.g. -2 or +3).'
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await onApplyDelta(product.id, parsedDelta, reason);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to record stock delta.'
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
        <View style={styles.card}>
          <Text style={styles.title}>Stock Delta Operation</Text>
          <Text style={styles.productName}>{product.name}</Text>

          <View style={styles.modeRow}>
            <Pressable
              style={[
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
                RESTOCK (+)
              </Text>
            </Pressable>
            <Pressable
              style={[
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
                ADJUSTMENT (+/-)
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>
            Delta Quantity (applied atomically as current_stock + delta)
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="numbers-and-punctuation"
            value={deltaText}
            onChangeText={(text) => {
              setDeltaText(text);
              setErrorMessage(null);
            }}
            placeholder={reason === 'RESTOCK' ? '10' : '-1'}
          />

          <View style={styles.presetsRow}>
            {(reason === 'RESTOCK' ? RESTOCK_PRESETS : ADJUST_PRESETS).map(
              (preset) => (
                <Pressable
                  key={preset}
                  style={styles.presetChip}
                  onPress={() => {
                    setDeltaText(String(preset));
                    setErrorMessage(null);
                  }}
                >
                  <Text style={styles.presetText}>
                    {preset > 0 ? `+${preset}` : `${preset}`}
                  </Text>
                </Pressable>
              )
            )}
          </View>

          <View style={styles.previewBox}>
            <Text style={styles.previewText}>
              Current: <Text style={styles.bold}>{product.current_stock}</Text>
            </Text>
            <Text style={styles.previewArrow}>→</Text>
            <Text style={styles.previewText}>
              After Delta:{' '}
              <Text
                style={[
                  styles.bold,
                  projectedStock < 0 && styles.negativePreview,
                ]}
              >
                {projectedStock}
              </Text>
            </Text>
          </View>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[
                styles.submitBtn,
                (!isValidDelta || submitting) && styles.submitBtnDisabled,
              ]}
              disabled={!isValidDelta || submitting}
              onPress={handleApply}
            >
              <Text style={styles.submitText}>
                {submitting ? 'Applying...' : 'Commit Delta'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  productName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeBtnActive: {
    backgroundColor: '#F0FDFA',
    borderColor: '#0F766E',
  },
  modeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
  },
  modeTextActive: {
    color: '#0F766E',
  },
  label: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  presetText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 10,
  },
  previewText: {
    fontSize: 14,
    color: '#475569',
  },
  previewArrow: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F766E',
  },
  bold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  negativePreview: {
    color: '#DC2626',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontWeight: '700',
    color: '#334155',
  },
  submitBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  submitText: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
