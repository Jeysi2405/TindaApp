import React, { useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError } from '../utils/haptics';
import {
  BottomSheet,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';

const LOGO_MARK = require('../../assets/logo-mark.png');

export interface QrPaymentModalProps {
  visible: boolean;
  amountDue: number;
  onCancel: () => void;
  onPaymentReceived: () => Promise<void>;
}

// 15x15 deterministic QRPh-style visual matrix (finder patterns + clean data modules)
const QR_MATRIX: readonly string[] = [
  '111111101011111',
  '100000100110001',
  '101110101010101',
  '101110100110101',
  '101110101110101',
  '100000100010001',
  '111111101011111',
  '000000001100000',
  '101101100011010',
  '010010000001101',
  '111111100010110',
  '100000101101001',
  '101110100110110',
  '101110101001011',
  '111111100110101',
];

function StoreQrCodeGraphic() {
  return (
    <View style={qrGraphicStyles.card}>
      <View style={qrGraphicStyles.matrix}>
        {QR_MATRIX.map((row, rIdx) => (
          <View key={rIdx} style={qrGraphicStyles.row}>
            {row.split('').map((cell, cIdx) => {
              const inCenter = rIdx >= 6 && rIdx <= 8 && cIdx >= 6 && cIdx <= 8;
              return (
                <View
                  key={cIdx}
                  style={[
                    qrGraphicStyles.cell,
                    cell === '1' && !inCenter && qrGraphicStyles.cellDark,
                  ]}
                />
              );
            })}
          </View>
        ))}

        <View style={qrGraphicStyles.centerLogoWrap}>
          <Image
            source={LOGO_MARK}
            style={qrGraphicStyles.centerLogo}
            resizeMode="contain"
          />
        </View>
      </View>
    </View>
  );
}

const qrGraphicStyles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    alignSelf: 'center',
  },
  matrix: {
    width: 176,
    height: 176,
    position: 'relative',
    justifyContent: 'space-between',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cell: {
    width: 10.5,
    height: 10.5,
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  cellDark: {
    backgroundColor: '#0F172A',
  },
  centerLogoWrap: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 40,
    height: 40,
    marginLeft: -20,
    marginTop: -20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  centerLogo: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
});

export function QrPaymentModal({
  visible,
  amountDue,
  onCancel,
  onPaymentReceived,
}: QrPaymentModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const handleConfirm = async () => {
    if (inFlightRef.current || submitting) return;
    inFlightRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onPaymentReceived();
    } catch (err) {
      hapticError();
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not complete payment.'
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      title="QR Payment"
      dismissible={!submitting}
      onClose={onCancel}
      footer={
        <>
          <SheetPrimaryButton
            label="Payment Received"
            loading={submitting}
            onPress={() => {
              handleConfirm().catch(() => {});
            }}
          />
          <SheetQuietButton
            label="Cancel"
            disabled={submitting}
            onPress={onCancel}
          />
        </>
      }
    >
      <View style={styles.body}>
        <View style={styles.amountHeader}>
          <Text style={styles.amountValue}>{formatPeso(amountDue)}</Text>
          <Text style={styles.walletsLine}>GCash · Maya · QRPh</Text>
        </View>

        <StoreQrCodeGraphic />

        <Text style={styles.caption}>
          Confirm payment in your e-wallet before completing.
        </Text>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
      </View>
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    body: {
      alignItems: 'center',
      gap: 18,
      paddingVertical: 4,
    },
    amountHeader: {
      alignItems: 'center',
      gap: 4,
    },
    amountValue: {
      fontSize: 32,
      fontFamily: FONTS.extraBold,
      color: theme.textPrimary,
    },
    walletsLine: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    caption: {
      fontSize: 12.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      textAlign: 'center',
    },
    errorText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.dangerText,
      textAlign: 'center',
    },
  });
}
