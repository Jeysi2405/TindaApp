import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { CartItem } from '../types/models';
import { hapticError, hapticSelect } from '../utils/haptics';
import {
  BottomSheet,
  SheetDivider,
  SheetPrimaryButton,
} from './BottomSheet';
import { AnimatedPop, ScalePressable, ShakeView } from './Motion';
import type { PaymentMethod } from './OfficialReceiptModal';
import { QrPaymentModal } from './QrPaymentModal';

export interface CartCheckoutModalProps {
  visible: boolean;
  items: readonly CartItem[];
  onClose: () => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onCompleteSale: (
    cashReceived: number,
    paymentMethod: PaymentMethod
  ) => Promise<void>;
}

const QUICK_BILLS = [20, 50, 100, 200, 500, 1000] as const;

export function CartCheckoutModal({
  visible,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onCompleteSale,
}: CartCheckoutModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashText, setCashText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const inFlightRef = useRef(false);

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

  const canCheckoutCash =
    items.length > 0 && !submitting && parsedCash + 0.0001 >= totalAmount;

  const handleConfirmCash = async () => {
    if (inFlightRef.current || submitting) return;
    if (!canCheckoutCash) {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage('Enter cash equal to or above Total Due.');
      return;
    }
    inFlightRef.current = true;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await onCompleteSale(parsedCash, 'CASH');
      setCashText('');
      setPaymentMethod('CASH');
      onClose();
    } catch (err) {
      hapticError();
      setShakeKey((k) => k + 1);
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save sale.'
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleQrPaymentReceived = async () => {
    if (inFlightRef.current || submitting) return;
    inFlightRef.current = true;
    setSubmitting(true);
    try {
      await onCompleteSale(totalAmount, 'QR_EWALLET');
      setQrModalOpen(false);
      setCashText('');
      setPaymentMethod('CASH');
      onClose();
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const primaryCta =
    paymentMethod === 'CASH' ? (
      <SheetPrimaryButton
        label={`Complete Sale · ${formatPeso(totalAmount)}`}
        disabled={!canCheckoutCash}
        loading={submitting}
        onPress={() => {
          handleConfirmCash().catch(() => {});
        }}
      />
    ) : (
      <SheetPrimaryButton
        label={`Show QR Code · ${formatPeso(totalAmount)}`}
        disabled={items.length === 0 || submitting}
        loading={submitting}
        onPress={() => setQrModalOpen(true)}
      />
    );

  return (
    <>
      <BottomSheet
        visible={visible}
        title="Current Order"
        dismissible={!submitting}
        onClose={onClose}
        headerAction={
          items.length > 0 ? (
            <Pressable
              style={({ pressed }) => [
                styles.clearAction,
                pressed && styles.clearActionPressed,
              ]}
              disabled={submitting}
              onPress={() => {
                hapticSelect();
                onClearCart();
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear order"
            >
              <Text style={styles.clearActionText}>Clear</Text>
            </Pressable>
          ) : null
        }
        footer={primaryCta}
      >
        {/* Crisp itemized rows with 1px hairline dividers */}
        <View style={styles.itemList}>
          {items.map((item, idx) => {
            const lineTotal = roundCurrency(
              item.product.unit_price * item.quantity
            );
            const atMaxStock = item.quantity >= item.product.current_stock;
            return (
              <View key={item.product.id}>
                <View style={styles.itemRow}>
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.product.name}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {formatPeso(item.product.unit_price)} × {item.quantity} ·{' '}
                      <Text style={styles.itemLineTotal}>
                        {formatPeso(lineTotal)}
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.stepperCluster}>
                    <ScalePressable
                      scaleTo={0.92}
                      haptic="tap"
                      contentStyle={styles.stepperBtn}
                      onPress={() => onUpdateQuantity(item.product.id, -1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease ${item.product.name}`}
                    >
                      <MaterialCommunityIcons
                        name="minus"
                        size={16}
                        color={theme.textPrimary}
                      />
                    </ScalePressable>

                    <AnimatedPop triggerKey={item.quantity} peakScale={1.18}>
                      <Text style={styles.qtyText}>{item.quantity}</Text>
                    </AnimatedPop>

                    <ScalePressable
                      scaleTo={0.92}
                      haptic="tap"
                      contentStyle={[
                        styles.stepperBtn,
                        atMaxStock && styles.stepperDisabled,
                      ]}
                      disabled={atMaxStock}
                      onPress={() => onUpdateQuantity(item.product.id, 1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase ${item.product.name}`}
                    >
                      <MaterialCommunityIcons
                        name="plus"
                        size={16}
                        color={theme.textPrimary}
                      />
                    </ScalePressable>

                    <Pressable
                      style={({ pressed }) => [
                        styles.removeBtn,
                        pressed && styles.removeBtnPressed,
                      ]}
                      onPress={() => {
                        hapticSelect();
                        onRemoveItem(item.product.id);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.product.name}`}
                    >
                      <MaterialCommunityIcons
                        name="trash-can-outline"
                        size={18}
                        color={theme.textMuted}
                      />
                    </Pressable>
                  </View>
                </View>
                {idx < items.length - 1 ? <SheetDivider /> : null}
              </View>
            );
          })}
        </View>

        <SheetDivider />

        {/* Oversized high-contrast Total Due */}
        <ShakeView shakeKey={shakeKey} style={styles.checkoutBlock}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Due</Text>
            <Text style={styles.totalAmount}>{formatPeso(totalAmount)}</Text>
          </View>

          {/* Flat 2-way payment selector */}
          <View style={styles.methodTrack}>
            <Pressable
              style={[
                styles.methodTab,
                paymentMethod === 'CASH' && styles.methodTabActive,
              ]}
              onPress={() => {
                hapticSelect();
                setPaymentMethod('CASH');
                setErrorMessage(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: paymentMethod === 'CASH' }}
            >
              <MaterialCommunityIcons
                name="cash"
                size={20}
                color={
                  paymentMethod === 'CASH'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
              />
              <Text
                style={[
                  styles.methodLabel,
                  paymentMethod === 'CASH' && styles.methodLabelActive,
                ]}
              >
                Cash
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.methodTab,
                paymentMethod === 'QR_EWALLET' && styles.methodTabActive,
              ]}
              onPress={() => {
                hapticSelect();
                setPaymentMethod('QR_EWALLET');
                setErrorMessage(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: paymentMethod === 'QR_EWALLET' }}
            >
              <MaterialCommunityIcons
                name="qrcode"
                size={19}
                color={
                  paymentMethod === 'QR_EWALLET'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
              />
              <Text
                style={[
                  styles.methodLabel,
                  paymentMethod === 'QR_EWALLET' && styles.methodLabelActive,
                ]}
              >
                QR / E-Wallet
              </Text>
            </Pressable>
          </View>

          {paymentMethod === 'CASH' ? (
            <View style={styles.cashSection}>
              <Text style={styles.fieldLabel}>Cash Tendered</Text>
              <View style={styles.cashInputWrap}>
                <Text style={styles.currencyPrefix}>₱</Text>
                <TextInput
                  style={styles.cashInput}
                  keyboardType="decimal-pad"
                  placeholder={totalAmount.toFixed(2)}
                  placeholderTextColor={theme.textMuted}
                  value={cashText}
                  onChangeText={(text) => {
                    setCashText(text);
                    setErrorMessage(null);
                  }}
                />
              </View>

              {/* Compact flat quick-cash chips */}
              <View style={styles.quickRow}>
                <ScalePressable
                  scaleTo={0.94}
                  haptic="select"
                  contentStyle={[styles.quickChip, styles.quickChipExact]}
                  onPress={() => {
                    setCashText(totalAmount.toFixed(2));
                    setErrorMessage(null);
                  }}
                >
                  <Text style={styles.quickChipExactText}>Exact</Text>
                </ScalePressable>

                {QUICK_BILLS.map((bill) => (
                  <ScalePressable
                    key={bill}
                    scaleTo={0.94}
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

              <SheetDivider />

              {/* Flat oversized Change Due readout */}
              <View style={styles.changeRow}>
                <Text style={styles.changeLabel}>
                  {changeAmount >= 0 ? 'Change Due' : 'Short'}
                </Text>
                <AnimatedPop triggerKey={changeAmount} peakScale={1.06}>
                  <Text
                    style={[
                      styles.changeValue,
                      changeAmount < 0 && styles.changeValueShort,
                    ]}
                  >
                    {formatPeso(Math.abs(changeAmount))}
                  </Text>
                </AnimatedPop>
              </View>

              {errorMessage ? (
                <Text style={styles.errorText}>{errorMessage}</Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.qrInlineRow}>
              <MaterialCommunityIcons
                name="qrcode-scan"
                size={22}
                color={theme.sheetAccent}
              />
              <Text style={styles.qrInlineText}>GCash · Maya · QRPh</Text>
            </View>
          )}
        </ShakeView>
      </BottomSheet>

      <QrPaymentModal
        visible={qrModalOpen}
        amountDue={totalAmount}
        onCancel={() => setQrModalOpen(false)}
        onPaymentReceived={handleQrPaymentReceived}
      />
    </>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    clearAction: {
      minHeight: 44,
      paddingHorizontal: 10,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    clearActionPressed: {
      opacity: 0.65,
    },
    clearActionText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.dangerText,
    },
    itemList: {
      marginTop: -6,
      marginBottom: 4,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 11,
      gap: 10,
    },
    itemInfo: {
      flex: 1,
      gap: 2,
    },
    itemName: {
      fontSize: 14,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    itemMeta: {
      fontSize: 12,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    itemLineTotal: {
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    stepperCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    stepperBtn: {
      width: 34,
      height: 34,
      borderRadius: 9,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperDisabled: {
      opacity: 0.35,
    },
    qtyText: {
      minWidth: 24,
      textAlign: 'center',
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    removeBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 2,
    },
    removeBtnPressed: {
      backgroundColor: theme.sheetInputBg,
    },
    checkoutBlock: {
      paddingTop: 14,
      gap: 14,
    },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    totalLabel: {
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    totalAmount: {
      fontSize: 28,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    methodTrack: {
      flexDirection: 'row',
      backgroundColor: theme.sheetInputBg,
      borderRadius: 12,
      padding: 3,
      gap: 3,
    },
    methodTab: {
      flex: 1,
      minHeight: 42,
      borderRadius: 9,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
    },
    methodTabActive: {
      backgroundColor: theme.sheetSurface,
    },
    methodLabel: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    methodLabelActive: {
      color: theme.textPrimary,
      fontFamily: FONTS.bold,
    },
    cashSection: {
      gap: 10,
    },
    fieldLabel: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    cashInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.sheetInputBg,
      borderRadius: 12,
      paddingHorizontal: 14,
      minHeight: 52,
      gap: 6,
    },
    currencyPrefix: {
      fontSize: 20,
      fontFamily: FONTS.bold,
      color: theme.textSecondary,
    },
    cashInput: {
      flex: 1,
      paddingVertical: 10,
      fontSize: 20,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    quickRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingBottom: 2,
    },
    quickChip: {
      paddingHorizontal: 12,
      minHeight: 36,
      borderRadius: 9,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickChipExact: {
      backgroundColor: theme.accentTranslucent,
    },
    quickChipText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    quickChipExactText: {
      fontSize: 12.5,
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
    },
    changeRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      paddingTop: 2,
    },
    changeLabel: {
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    changeValue: {
      fontSize: 24,
      fontFamily: FONTS.extraBold,
      color: theme.sheetAccent,
    },
    changeValueShort: {
      color: theme.dangerText,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
    qrInlineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
    },
    qrInlineText: {
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
  });
}
