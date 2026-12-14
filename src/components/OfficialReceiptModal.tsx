import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { formatPeso, roundCurrency } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { Sale } from '../types/models';
import {
  BottomSheet,
  SheetDivider,
  SheetInfoRow,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';
import { AnimatedCheckmark } from './Motion';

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
  /** Primary button label override (e.g. "Done" when viewing a past sale from Sales tab). */
  primaryLabel?: string;
  /** Optional callback to cancel/void a past sale from the Sales history screen. */
  onCancelSale?: (sale: Sale) => void;
}

function formatTxnId(saleId: string): string {
  const cleaned = saleId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = cleaned.slice(-6) || '000001';
  return `TXN-${suffix}`;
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
  const methodLabel = receipt.paymentMethod === 'QR_EWALLET' ? 'QR' : 'Cash';

  const lines = [
    'TINDAAPP',
    'RECEIPT',
    '------------------------------',
    `ID:   ${txnId}`,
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
  lines.push(`TOTAL:  ${formatPeso(receipt.sale.total_amount)}`);
  if (receipt.paymentMethod === 'CASH') {
    lines.push(`Cash:   ${formatPeso(receipt.sale.cash_received)}`);
    if (receipt.sale.change_amount > 0) {
      lines.push(`Change: ${formatPeso(receipt.sale.change_amount)}`);
    }
  }
  lines.push('------------------------------');
  lines.push('Thank you!');
  return lines.join('\n');
}

export function OfficialReceiptModal({
  visible,
  receipt,
  onNewOrder,
  primaryLabel = 'New Sale',
  onCancelSale,
}: OfficialReceiptModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [shareError, setShareError] = useState<string | null>(null);

  if (!receipt) {
    return null;
  }

  const txnId = formatTxnId(receipt.sale.id);
  const dateLabel = formatReceiptDateTime(receipt.sale.created_at);
  const methodLabel = receipt.paymentMethod === 'QR_EWALLET' ? 'QR' : 'Cash';

  const handlePrintReceipt = async () => {
    setShareError(null);
    try {
      await Share.share({
        title: `Receipt ${txnId}`,
        message: buildPrintableReceiptText(receipt),
      });
    } catch (err) {
      setShareError(
        err instanceof Error ? err.message : 'Could not share receipt.'
      );
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="Receipt"
      onClose={() => {
        setShareError(null);
        onNewOrder();
      }}
      footer={
        <>
          <SheetPrimaryButton
            label={primaryLabel}
            onPress={() => {
              setShareError(null);
              onNewOrder();
            }}
          />
          <View style={styles.secondaryActions}>
            <SheetQuietButton
              style={styles.flexOne}
              label="Share"
              icon="printer-outline"
              onPress={() => {
                handlePrintReceipt().catch(() => {});
              }}
            />
            {onCancelSale ? (
              <SheetQuietButton
                style={styles.flexOne}
                label="Cancel Sale"
                tone="danger"
                onPress={() => onCancelSale(receipt.sale)}
              />
            ) : null}
          </View>
        </>
      }
    >
      {/* Flat high-contrast total hero */}
      <View style={styles.hero}>
        <Text style={styles.heroTotal}>
          {formatPeso(receipt.sale.total_amount)}
        </Text>
        <View style={styles.paidRow}>
          <AnimatedCheckmark size={20} color={theme.sheetAccent} />
          <Text style={styles.paidText}>Paid · {methodLabel}</Text>
        </View>
      </View>

      <SheetDivider />

      {/* Flat receipt metadata */}
      <View style={styles.section}>
        <SheetInfoRow label="ID" value={txnId} />
        <SheetDivider />
        <SheetInfoRow label="Date" value={dateLabel} />
      </View>

      <SheetDivider />

      {/* Scannable itemized receipt lines */}
      <View style={styles.itemsSection}>
        {receipt.items.map((item, idx) => {
          const lineTotal = roundCurrency(item.unitPrice * item.quantity);
          return (
            <View key={`${item.productId}-${idx}`}>
              <View style={styles.itemRow}>
                <View style={styles.itemLeft}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.quantity}× {item.productName}
                  </Text>
                  <Text style={styles.itemUnit}>
                    {formatPeso(item.unitPrice)} each
                  </Text>
                </View>
                <Text style={styles.itemTotal}>{formatPeso(lineTotal)}</Text>
              </View>
              {idx < receipt.items.length - 1 ? <SheetDivider /> : null}
            </View>
          );
        })}
      </View>

      {receipt.paymentMethod === 'CASH' ? (
        <>
          <SheetDivider />
          <View style={styles.section}>
            <SheetInfoRow
              label="Cash"
              value={formatPeso(receipt.sale.cash_received)}
            />
            {receipt.sale.change_amount > 0 ? (
              <>
                <SheetDivider />
                <SheetInfoRow
                  label="Change"
                  value={formatPeso(receipt.sale.change_amount)}
                  valueTone="accent"
                />
              </>
            ) : null}
          </View>
        </>
      ) : null}

      {shareError ? <Text style={styles.errorText}>{shareError}</Text> : null}
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    flexOne: {
      flex: 1,
    },
    secondaryActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    hero: {
      alignItems: 'center',
      paddingTop: 4,
      paddingBottom: 16,
      gap: 6,
    },
    heroTotal: {
      fontSize: 32,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    paidRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    paidText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.sheetAccent,
    },
    section: {
      paddingVertical: 2,
    },
    itemsSection: {
      paddingVertical: 2,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 10,
      gap: 12,
    },
    itemLeft: {
      flex: 1,
      gap: 2,
    },
    itemName: {
      fontSize: 14,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    itemUnit: {
      fontSize: 12,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
    },
    itemTotal: {
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      textAlign: 'center',
      marginTop: 8,
    },
  });
}
