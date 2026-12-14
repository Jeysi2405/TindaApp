import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
import type { CartItem } from '../types/models';
import { hapticError } from '../utils/haptics';
import { AnimatedPop, ScalePressable, ShakeView } from './Motion';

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
  const [shakeKey, setShakeKey] = useState(0);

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
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage('Cash is not enough.');
      return;
    }
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onCompleteSale(parsedCash);
      setCashText('');
      onClose();
    } catch (err) {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save sale.'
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
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Checkout</Text>
            <View style={styles.headerActions}>
              {items.length > 0 ? (
                <ScalePressable
                  scaleTo={0.94}
                  haptic="tap"
                  contentStyle={styles.clearBtn}
                  onPress={onClearCart}
                >
                  <Text style={styles.clearText}>Clear</Text>
                </ScalePressable>
              ) : null}
              <ScalePressable
                scaleTo={0.94}
                haptic="tap"
                contentStyle={styles.closeBtn}
                onPress={onClose}
              >
                <Text style={styles.closeText}>Close</Text>
              </ScalePressable>
            </View>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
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
                      {formatPeso(item.product.unit_price)} each ·{' '}
                      {item.product.current_stock} left
                    </Text>
                  </View>

                  <View style={styles.qtyControls}>
                    <ScalePressable
                      scaleTo={0.9}
                      haptic="tap"
                      contentStyle={styles.qtyBtn}
                      onPress={() => onUpdateQuantity(item.product.id, -1)}
                    >
                      <Text style={styles.qtyBtnText}>−</Text>
                    </ScalePressable>
                    <AnimatedPop triggerKey={item.quantity} peakScale={1.2}>
                      <Text style={styles.qtyValue}>{item.quantity}</Text>
                    </AnimatedPop>
                    <ScalePressable
                      scaleTo={0.9}
                      haptic="tap"
                      contentStyle={[
                        styles.qtyBtn,
                        atMaxStock && styles.qtyBtnDisabled,
                      ]}
                      disabled={atMaxStock}
                      onPress={() => onUpdateQuantity(item.product.id, 1)}
                    >
                      <Text style={styles.qtyBtnText}>+</Text>
                    </ScalePressable>
                  </View>

                  <Text style={styles.lineTotal}>{formatPeso(lineTotal)}</Text>
                </View>
              );
            })}
          </ScrollView>

          <ShakeView shakeKey={shakeKey} style={styles.summaryBox}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatPeso(totalAmount)}</Text>
            </View>

            <Text style={styles.inputLabel}>Cash Given</Text>
            <TextInput
              style={styles.cashInput}
              keyboardType="decimal-pad"
              placeholder={totalAmount.toFixed(2)}
              placeholderTextColor={DARK_THEME.textMuted}
              value={cashText}
              onChangeText={(text) => {
                setCashText(text);
                setErrorMessage(null);
              }}
            />

            <View style={styles.quickRow}>
              <ScalePressable
                scaleTo={0.93}
                haptic="select"
                contentStyle={[styles.quickChip, styles.quickChipAccent]}
                onPress={() => {
                  setCashText(totalAmount.toFixed(2));
                  setErrorMessage(null);
                }}
              >
                <Text style={styles.quickChipAccentText}>Exact</Text>
              </ScalePressable>
              {QUICK_BILLS.map((bill) => (
                <ScalePressable
                  key={bill}
                  scaleTo={0.93}
                  haptic="select"
                  contentStyle={styles.quickChip}
                  onPress={() => {
                    setCashText(String(bill));
                    setErrorMessage(null);
                  }}
                >
                  <Text style={styles.quickChipText}>₱{bill}</Text>
                </ScalePressable>
              ))}
            </View>

            <View
              style={[
                styles.changeRow,
                changeAmount < 0 ? styles.changeRowShort : styles.changeRowOk,
              ]}
            >
              <View>
                <Text style={styles.changeLabel}>CHANGE</Text>
                <Text style={styles.changeSub}>
                  {changeAmount >= 0 ? 'Return to customer' : 'Cash still needed'}
                </Text>
              </View>
              <AnimatedPop triggerKey={changeAmount} peakScale={1.08}>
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
              </AnimatedPop>
            </View>

            {errorMessage ? (
              <Text style={styles.errorText}>{errorMessage}</Text>
            ) : null}

            <ScalePressable
              scaleTo={0.97}
              haptic="medium"
              contentStyle={[
                styles.confirmBtn,
                !canCheckout && styles.confirmBtnDisabled,
              ]}
              disabled={!canCheckout}
              onPress={handleConfirm}
            >
              <Text style={styles.confirmBtnText}>
                {submitting
                  ? 'Saving...'
                  : `Done · ${formatPeso(totalAmount)}`}
              </Text>
            </ScalePressable>
          </ShakeView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: DARK_THEME.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: DARK_THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: DARK_THEME.border,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: DARK_THEME.handle,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  clearBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DARK_THEME.dangerBg,
    borderWidth: 1,
    borderColor: DARK_THEME.dangerBorder,
  },
  clearText: {
    color: DARK_THEME.dangerText,
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  closeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  closeText: {
    color: DARK_THEME.textPrimary,
    fontFamily: FONTS.semiBold,
    fontSize: 12,
  },
  list: {
    maxHeight: 230,
    paddingHorizontal: 18,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
    gap: 8,
  },
  cartRowInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  itemMeta: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textSecondary,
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
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnDisabled: {
    opacity: 0.4,
  },
  qtyBtnText: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  qtyValue: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  lineTotal: {
    minWidth: 68,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: DARK_THEME.accentBright,
  },
  summaryBox: {
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 10,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textSecondary,
  },
  totalValue: {
    fontSize: 22,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.textPrimary,
  },
  inputLabel: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cashInput: {
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
    backgroundColor: DARK_THEME.background,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  quickChipAccent: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderColor: DARK_THEME.accentBorder,
  },
  quickChipText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
  },
  quickChipAccentText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: DARK_THEME.accentBright,
  },
  changeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: DARK_THEME.background,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  changeRowOk: {
    borderColor: DARK_THEME.okBorder,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  changeRowShort: {
    borderColor: DARK_THEME.dangerBorder,
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
  },
  changeLabel: {
    fontSize: 10.5,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textSecondary,
    letterSpacing: 0.7,
  },
  changeSub: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
    marginTop: 1,
  },
  changeValue: {
    fontSize: 22,
    fontFamily: FONTS.extraBold,
    color: DARK_THEME.okText,
  },
  changeShort: {
    color: DARK_THEME.dangerText,
  },
  errorText: {
    color: DARK_THEME.dangerText,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
  },
  confirmBtn: {
    backgroundColor: DARK_THEME.accent,
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  confirmBtnDisabled: {
    backgroundColor: DARK_THEME.surfaceElevated,
    opacity: 0.6,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: FONTS.extraBold,
  },
});
