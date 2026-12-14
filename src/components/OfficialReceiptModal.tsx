import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Sale } from '../types/models';
import { hapticSelect } from '../utils/haptics';
import { ScalePressable } from './Motion';

const LOGO_MARK = require('../../assets/logo-mark.png');

export type PaymentMethod = 'CASH' | 'QR_EWALLET';

export interface ReceiptLineItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface OfficialReceiptData {
  sale: Sale;
  items: readonly ReceiptLineItem[];
  paymentMethod: PaymentMethod;
}

export interface OfficialReceiptModalProps {
  visible: boolean;
  receipt: OfficialReceiptData | null;
  onNewOrder: () => void;
}

function formatTxnId(saleId: string): string {
  const cleaned = saleId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = cleaned.slice(-6) || '000001';
  return `#TXN-${suffix}`;
}

function formatReceiptDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function buildPrintableReceiptText(receipt: OfficialReceiptData): string {
  const txnId = formatTxnId(receipt.sale.id);
  const dt = formatReceiptDateTime(receipt.sale.created_at);
  const methodLabel =
    receipt.paymentMethod === 'QR_EWALLET' ? 'QR / E-Wallet' : 'Cash';

  const lines = [
    'TINDAAPP STORE',
    'OFFICIAL RECEIPT',
    '------------------------------',
    `TXN:  ${txnId}`,
    `Date: ${dt}`,
    `Pay:  ${methodLabel}`,
    '------------------------------',
  ];

  for (const item of receipt.items) {
    const lineTotal = roundCurrency(item.unitPrice * item.quantity);
    lines.push(
      `${item.quantity}x ${item.productName} — ${formatPeso(lineTotal)}`
    );
  }

  lines.push('------------------------------');
  lines.push(`TOTAL PAID: ${formatPeso(receipt.sale.total_amount)}`);
  if (receipt.paymentMethod === 'CASH') {
    lines.push(`Cash:       ${formatPeso(receipt.sale.cash_received)}`);
    lines.push(`Change:     ${formatPeso(receipt.sale.change_amount)}`);
  }
  lines.push('------------------------------');
  lines.push('Thank you for shopping!');
  return lines.join('\n');
}

export function OfficialReceiptModal({
  visible,
  receipt,
  onNewOrder,
}: OfficialReceiptModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  if (!visible || !receipt) {
    return null;
  }

  const txnId = formatTxnId(receipt.sale.id);
  const dateLabel = formatReceiptDateTime(receipt.sale.created_at);
  const methodLabel =
    receipt.paymentMethod === 'QR_EWALLET' ? 'QR / E-Wallet' : 'Cash';

  const handlePrintReceipt = async () => {
    hapticSelect();
    try {
      await Share.share({
        title: `Official Receipt ${txnId}`,
        message: buildPrintableReceiptText(receipt),
      });
    } catch (err) {
      Alert.alert(
        'Print / Share Unavailable',
        err instanceof Error ? err.message : 'Could not open print sheet.'
      );
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onNewOrder}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Store Header */}
          <View style={styles.storeHeader}>
            <View style={styles.successRing}>
              <Image
                source={LOGO_MARK}
                style={styles.logo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.storeName}>TindaApp Store</Text>
            <View style={styles.receiptPill}>
              <MaterialCommunityIcons
                name="check-circle"
                size={13}
                color={theme.okText}
              />
              <Text style={styles.receiptPillText}>OFFICIAL RECEIPT</Text>
            </View>
          </View>

          {/* Transaction Meta */}
          <View style={styles.metaCard}>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Transaction ID</Text>
              <Text style={styles.metaValueBold}>{txnId}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Date & Time</Text>
              <Text style={styles.metaValue}>{dateLabel}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>Payment Method</Text>
              <Text style={styles.metaValueBold}>{methodLabel}</Text>
            </View>
          </View>

          {/* Itemized List */}
          <ScrollView
            style={styles.itemsScroll}
            showsVerticalScrollIndicator={false}
          >
            {receipt.items.map((item) => {
              const lineTotal = roundCurrency(item.unitPrice * item.quantity);
              return (
                <View key={item.productId} style={styles.itemRow}>
                  <View style={styles.itemLeft}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.quantity}× {item.productName}
                    </Text>
                    <Text style={styles.itemUnit}>
                      {formatPeso(item.unitPrice)} each
                    </Text>
                  </View>
                  <Text style={styles.itemTotal}>{formatPeso(lineTotal)}</Text>
                </View>
              );
            })}
          </ScrollView>

          {/* Payment Summary */}
          <View style={styles.summaryBox}>
            {receipt.paymentMethod === 'CASH' ? (
              <>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Cash Tendered</Text>
                  <Text style={styles.summaryVal}>
                    {formatPeso(receipt.sale.cash_received)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Change Due</Text>
                  <Text style={styles.summaryVal}>
                    {formatPeso(receipt.sale.change_amount)}
                  </Text>
                </View>
              </>
            ) : null}

            <View style={styles.totalDivider} />

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Paid</Text>
              <Text style={styles.totalValue}>
                {formatPeso(receipt.sale.total_amount)}
              </Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            <ScalePressable
              scaleTo={0.96}
              haptic="tap"
              style={styles.flexOne}
              contentStyle={styles.printBtn}
              onPress={() => {
                handlePrintReceipt().catch(() => {});
              }}
            >
              <MaterialCommunityIcons
                name="printer-outline"
                size={18}
                color={theme.textPrimary}
              />
              <Text style={styles.printBtnText}>Print Receipt</Text>
            </ScalePressable>

            <ScalePressable
              scaleTo={0.96}
              haptic="medium"
              style={styles.flexOne}
              contentStyle={styles.newOrderBtn}
              onPress={onNewOrder}
            >
              <Text style={styles.newOrderText}>New Order</Text>
            </ScalePressable>
          </View>
        </View>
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
      padding: 18,
    },
    card: {
      backgroundColor: theme.surface,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 18,
      gap: 14,
      maxHeight: '88%',
    },
    storeHeader: {
      alignItems: 'center',
      gap: 6,
    },
    successRing: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: theme.okBg,
      borderWidth: 1,
      borderColor: theme.okBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logo: {
      width: 34,
      height: 34,
      borderRadius: 9,
    },
    storeName: {
      fontSize: 18,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    receiptPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: theme.okBg,
      borderWidth: 1,
      borderColor: theme.okBorder,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
    },
    receiptPillText: {
      fontSize: 10,
      fontFamily: FONTS.extraBold,
      color: theme.okText,
      letterSpacing: 0.7,
    },
    metaCard: {
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 12,
      paddingVertical: 10,
      gap: 6,
    },
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    metaLabel: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    metaValue: {
      fontSize: 11.5,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    metaValueBold: {
      fontSize: 12,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    itemsScroll: {
      maxHeight: 170,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
      gap: 10,
    },
    itemLeft: {
      flex: 1,
      gap: 1,
    },
    itemName: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    itemUnit: {
      fontSize: 11,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
    },
    itemTotal: {
      fontSize: 13,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    summaryBox: {
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 12,
      gap: 6,
    },
    summaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    summaryLabel: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    summaryVal: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    totalDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.borderStrong,
      marginVertical: 2,
    },
    totalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    totalLabel: {
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    totalValue: {
      fontSize: 20,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
    },
    printBtn: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 10,
    },
    printBtnText: {
      fontSize: 13,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    newOrderBtn: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: theme.accent,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    newOrderText: {
      fontSize: 13.5,
      fontFamily: FONTS.extraBold,
      color: '#FFFFFF',
    },
  });
}
