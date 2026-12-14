import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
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
      setErrorMessage('Cash tendered is less than Total Due.');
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

  return (
    <>
      <Modal
        visible={visible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!submitting) onClose();
        }}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.handle} />

            {/* Sheet Header: Current Order + #TXN-NEW badge */}
            <View style={styles.header}>
              <View style={styles.titleCluster}>
                <Text style={styles.title}>Current Order</Text>
                <View style={styles.txnBadge}>
                  <Text style={styles.txnBadgeText}>#TXN-NEW</Text>
                </View>
              </View>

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
                <Pressable
                  style={({ pressed }) => [
                    styles.closeIconBtn,
                    pressed && styles.closeIconBtnPressed,
                  ]}
                  onPress={() => {
                    hapticSelect();
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Close order"
                >
                  <MaterialCommunityIcons
                    name="close"
                    size={22}
                    color={theme.textPrimary}
                  />
                </Pressable>
              </View>
            </View>

            {/* Cart Line Items with - / qty / + and Delete controls */}
            <ScrollView
              style={styles.list}
              showsVerticalScrollIndicator={false}
            >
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
                        {formatPeso(item.product.unit_price)} × {item.quantity} ·{' '}
                        <Text style={styles.itemLineStrong}>
                          {formatPeso(lineTotal)}
                        </Text>
                      </Text>
                    </View>

                    <View style={styles.qtyControls}>
                      <ScalePressable
                        scaleTo={0.9}
                        haptic="tap"
                        contentStyle={styles.qtyBtn}
                        onPress={() => onUpdateQuantity(item.product.id, -1)}
                        accessibilityLabel={`Decrease ${item.product.name}`}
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
                        accessibilityLabel={`Increase ${item.product.name}`}
                      >
                        <Text style={styles.qtyBtnText}>+</Text>
                      </ScalePressable>
                      <ScalePressable
                        scaleTo={0.9}
                        haptic="tap"
                        contentStyle={styles.deleteBtn}
                        onPress={() => onRemoveItem(item.product.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${item.product.name}`}
                      >
                        <MaterialCommunityIcons
                          name="trash-can-outline"
                          size={16}
                          color={theme.dangerText}
                        />
                      </ScalePressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            {/* Totals + Payment Method + Cash / QR Controls */}
            <ShakeView shakeKey={shakeKey} style={styles.summaryBox}>
              <View style={styles.totalsBlock}>
                <View style={styles.subtotalRow}>
                  <Text style={styles.subtotalLabel}>Subtotal</Text>
                  <Text style={styles.subtotalValue}>
                    {formatPeso(totalAmount)}
                  </Text>
                </View>
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Total Due</Text>
                  <Text style={styles.totalValue}>
                    {formatPeso(totalAmount)}
                  </Text>
                </View>
              </View>

              {/* Payment Method Selector: Cash / QR & E-Wallet */}
              <View style={styles.methodTrack}>
                <Pressable
                  style={[
                    styles.methodBtn,
                    paymentMethod === 'CASH' && styles.methodBtnActive,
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
                    size={18}
                    color={
                      paymentMethod === 'CASH'
                        ? theme.accentBright
                        : theme.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.methodText,
                      paymentMethod === 'CASH' && styles.methodTextActive,
                    ]}
                  >
                    Cash
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.methodBtn,
                    paymentMethod === 'QR_EWALLET' && styles.methodBtnActive,
                  ]}
                  onPress={() => {
                    hapticSelect();
                    setPaymentMethod('QR_EWALLET');
                    setErrorMessage(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: paymentMethod === 'QR_EWALLET',
                  }}
                >
                  <MaterialCommunityIcons
                    name="qrcode"
                    size={17}
                    color={
                      paymentMethod === 'QR_EWALLET'
                        ? theme.accentBright
                        : theme.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.methodText,
                      paymentMethod === 'QR_EWALLET' && styles.methodTextActive,
                    ]}
                  >
                    QR / E-Wallet
                  </Text>
                </Pressable>
              </View>

              {paymentMethod === 'CASH' ? (
                <>
                  <View style={styles.cashFieldGroup}>
                    <Text style={styles.inputLabel}>Cash Tendered (₱)</Text>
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
                      changeAmount < 0
                        ? styles.changeRowShort
                        : styles.changeRowOk,
                    ]}
                  >
                    <View>
                      <Text style={styles.changeLabel}>CHANGE DUE</Text>
                      <Text style={styles.changeSub}>
                        {changeAmount >= 0
                          ? 'Return to customer'
                          : 'Cash still needed'}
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
                      !canCheckoutCash && styles.confirmBtnDisabled,
                    ]}
                    disabled={!canCheckoutCash}
                    onPress={() => {
                      handleConfirmCash().catch(() => {});
                    }}
                  >
                    {submitting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.confirmBtnText}>
                        Complete Sale · {formatPeso(totalAmount)}
                      </Text>
                    )}
                  </ScalePressable>
                </>
              ) : (
                <View style={styles.qrPreviewBox}>
                  <View style={styles.qrPreviewInfo}>
                    <MaterialCommunityIcons
                      name="qrcode-scan"
                      size={22}
                      color={theme.accent}
                    />
                    <View style={styles.qrPreviewTextBlock}>
                      <Text style={styles.qrPreviewTitle}>
                        GCash · Maya · QRPh
                      </Text>
                      <Text style={styles.qrPreviewSub}>
                        Display store QR code for customer scan & verification.
                      </Text>
                    </View>
                  </View>

                  <ScalePressable
                    scaleTo={0.97}
                    haptic="medium"
                    contentStyle={[
                      styles.confirmBtn,
                      (items.length === 0 || submitting) &&
                        styles.confirmBtnDisabled,
                    ]}
                    disabled={items.length === 0 || submitting}
                    onPress={() => setQrModalOpen(true)}
                  >
                    <Text style={styles.confirmBtnText}>
                      Scan QR to Pay · {formatPeso(totalAmount)}
                    </Text>
                  </ScalePressable>
                </View>
              )}
            </ShakeView>
          </View>
        </View>
      </Modal>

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
    backdrop: {
      flex: 1,
      backgroundColor: theme.backdrop,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: theme.border,
      maxHeight: '90%',
      paddingBottom: 22,
    },
    handle: {
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.handle,
      alignSelf: 'center',
      marginTop: 10,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 18,
      paddingRight: 10,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    titleCluster: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      fontSize: 18,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    txnBadge: {
      backgroundColor: theme.accentTranslucent,
      borderWidth: 1,
      borderColor: theme.accentBorder,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    txnBadgeText: {
      fontSize: 10,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
      letterSpacing: 0.4,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    clearBtn: {
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 9,
      backgroundColor: theme.dangerBg,
      borderWidth: 1,
      borderColor: theme.dangerBorder,
    },
    clearText: {
      color: theme.dangerText,
      fontFamily: FONTS.bold,
      fontSize: 12,
    },
    closeIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIconBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    list: {
      maxHeight: 200,
      paddingHorizontal: 18,
    },
    cartRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
      gap: 8,
    },
    cartRowInfo: {
      flex: 1,
      gap: 2,
    },
    itemName: {
      fontSize: 13.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    itemMeta: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    itemLineStrong: {
      fontFamily: FONTS.bold,
      color: theme.accentBright,
    },
    qtyControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    qtyBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyBtnDisabled: {
      opacity: 0.4,
    },
    qtyBtnText: {
      fontSize: 17,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    qtyValue: {
      minWidth: 22,
      textAlign: 'center',
      fontSize: 13.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    deleteBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: theme.dangerBg,
      borderWidth: 1,
      borderColor: theme.dangerBorder,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 2,
    },
    summaryBox: {
      paddingHorizontal: 18,
      paddingTop: 12,
      gap: 10,
    },
    totalsBlock: {
      gap: 4,
    },
    subtotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    subtotalLabel: {
      fontSize: 12.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    subtotalValue: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    totalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    totalLabel: {
      fontSize: 14.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    totalValue: {
      fontSize: 22,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
    },
    methodTrack: {
      flexDirection: 'row',
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 3,
      gap: 4,
    },
    methodBtn: {
      flex: 1,
      minHeight: 42,
      borderRadius: 9,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    methodBtnActive: {
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.accentBorder,
    },
    methodText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    methodTextActive: {
      color: theme.textPrimary,
      fontFamily: FONTS.bold,
    },
    cashFieldGroup: {
      gap: 5,
    },
    inputLabel: {
      fontSize: 11,
      fontFamily: FONTS.bold,
      color: theme.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    cashInput: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 18,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      backgroundColor: theme.surfaceSubtle,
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
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
    },
    quickChipAccent: {
      backgroundColor: theme.accentTranslucent,
      borderColor: theme.accentBorder,
    },
    quickChipText: {
      fontSize: 12,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    quickChipAccentText: {
      fontSize: 12,
      fontFamily: FONTS.bold,
      color: theme.accentBright,
    },
    changeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 13,
    },
    changeRowOk: {
      borderColor: theme.okBorder,
      backgroundColor: theme.okBg,
    },
    changeRowShort: {
      borderColor: theme.dangerBorder,
      backgroundColor: theme.dangerBg,
    },
    changeLabel: {
      fontSize: 10.5,
      fontFamily: FONTS.bold,
      color: theme.textSecondary,
      letterSpacing: 0.7,
    },
    changeSub: {
      fontSize: 11,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
      marginTop: 1,
    },
    changeValue: {
      fontSize: 21,
      fontFamily: FONTS.extraBold,
      color: theme.okText,
    },
    changeShort: {
      color: theme.dangerText,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12,
      fontFamily: FONTS.semiBold,
    },
    qrPreviewBox: {
      gap: 10,
    },
    qrPreviewInfo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 12,
    },
    qrPreviewTextBlock: {
      flex: 1,
      gap: 2,
    },
    qrPreviewTitle: {
      fontSize: 13,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    qrPreviewSub: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 16,
    },
    confirmBtn: {
      backgroundColor: theme.accent,
      minHeight: 52,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 2,
    },
    confirmBtnDisabled: {
      backgroundColor: theme.surfaceElevated,
      opacity: 0.55,
    },
    confirmBtnText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontFamily: FONTS.extraBold,
    },
  });
}
