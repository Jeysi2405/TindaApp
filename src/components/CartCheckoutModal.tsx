import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import type { CartItem } from '../types/models';

export interface CartCheckoutModalProps {
  visible: boolean;
  items: readonly CartItem[];
  onClose: () => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onClearCart: () => void;
  onCompleteSale: (cashReceived: number) => Promise<void>;
}

const QUICK_BILLS = [20, 50, 100, 200, 500, 1000] as const;

export function CartCheckoutModal({
  visible,
  items,
  onClose,
  onUpdateQuantity,
  onClearCart,
  onCompleteSale,
}: CartCheckoutModalProps) {
  const [cashText, setCashText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalAmount = useMemo(
    () =>
      roundCurrency(
        items.reduce(
          (sum, item) => sum + item.product.unit_price * item.quantity,
          0
        )
      ),
    [items]
  );

  const parsedCash = useMemo(() => {
    const num = Number.parseFloat(cashText);
    return Number.isFinite(num) ? roundCurrency(num) : 0;
  }, [cashText]);

  const changeAmount = useMemo(
    () => roundCurrency(parsedCash - totalAmount),
    [parsedCash, totalAmount]
  );

  const canCheckout =
    items.length > 0 && !submitting && parsedCash + 0.0001 >= totalAmount;

  const handleConfirm = async () => {
    if (!canCheckout) {
      setErrorMessage('Enter cash received equal to or greater than total.');
      return;
    }
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onCompleteSale(parsedCash);
      setCashText('');
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to save sale locally.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Checkout</Text>
            <View style={styles.headerActions}>
              {items.length > 0 ? (
                <Pressable onPress={onClearCart} style={styles.clearBtn}>
                  <Text style={styles.clearText}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <Text style={styles.closeText}>Close</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView style={styles.list}>
            {items.map((item) => {
              const lineTotal = roundCurrency(
                item.product.unit_price * item.quantity
              );
              const atMaxStock = item.quantity >= item.product.current_stock;
              return (
                <View key={item.product.id} style={styles.cartRow}>
                  <View style={styles.cartRowInfo}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.product.name}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {formatPeso(item.product.unit_price)} each • Stock:{' '}
                      {item.product.current_stock}
                    </Text>
                  </View>

                  <View style={styles.qtyControls}>
                    <Pressable
                      style={styles.qtyBtn}
                      onPress={() => onUpdateQuantity(item.product.id, -1)}
                    >
                      <Text style={styles.qtyBtnText}>-</Text>
                    </Pressable>
                    <Text style={styles.qtyValue}>{item.quantity}</Text>
                    <Pressable
                      style={[
                        styles.qtyBtn,
                        atMaxStock && styles.qtyBtnDisabled,
                      ]}
                      disabled={atMaxStock}
                      onPress={() => onUpdateQuantity(item.product.id, 1)}
                    >
                      <Text style={styles.qtyBtnText}>+</Text>
                    </Pressable>
                  </View>

                  <Text style={styles.lineTotal}>{formatPeso(lineTotal)}</Text>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.summaryBox}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Due</Text>
              <Text style={styles.totalValue}>{formatPeso(totalAmount)}</Text>
            </View>

            <Text style={styles.inputLabel}>Cash Received (Bayad)</Text>
            <TextInput
              style={styles.cashInput}
              keyboardType="decimal-pad"
              placeholder={totalAmount.toFixed(2)}
              value={cashText}
              onChangeText={(text) => {
                setCashText(text);
                setErrorMessage(null);
              }}
            />

            <View style={styles.quickRow}>
              <Pressable
                style={styles.quickChip}
                onPress={() => {
                  setCashText(totalAmount.toFixed(2));
                  setErrorMessage(null);
                }}
              >
                <Text style={styles.quickChipText}>Exact</Text>
              </Pressable>
              {QUICK_BILLS.map((bill) => (
                <Pressable
                  key={bill}
                  style={styles.quickChip}
                  onPress={() => {
                    setCashText(String(bill));
                    setErrorMessage(null);
                  }}
                >
                  <Text style={styles.quickChipText}>₱{bill}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.changeRow}>
              <Text style={styles.changeLabel}>Change (Sukli)</Text>
              <Text
                style={[
                  styles.changeValue,
                  changeAmount < 0 && styles.changeShort,
                ]}
              >
                {changeAmount >= 0
                  ? formatPeso(changeAmount)
                  : `Short ${formatPeso(Math.abs(changeAmount))}`}
              </Text>
            </View>

            {errorMessage ? (
              <Text style={styles.errorText}>{errorMessage}</Text>
            ) : null}

            <Pressable
              style={[
                styles.confirmBtn,
                !canCheckout && styles.confirmBtnDisabled,
              ]}
              disabled={!canCheckout}
              onPress={handleConfirm}
            >
              <Text style={styles.confirmBtnText}>
                {submitting
                  ? 'Saving Offline...'
                  : `Complete Sale • ${formatPeso(totalAmount)}`}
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
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
  },
  clearText: {
    color: '#B91C1C',
    fontWeight: '700',
    fontSize: 13,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  closeText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 13,
  },
  list: {
    maxHeight: 240,
    paddingHorizontal: 16,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  cartRowInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  itemMeta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnDisabled: {
    opacity: 0.4,
  },
  qtyBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  qtyValue: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  lineTotal: {
    minWidth: 68,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
  },
  summaryBox: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
  },
  cashInput: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  changeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  changeLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  changeValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
  },
  changeShort: {
    color: '#DC2626',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '600',
  },
  confirmBtn: {
    backgroundColor: '#059669',
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  confirmBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
