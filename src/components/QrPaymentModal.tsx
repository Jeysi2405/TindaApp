import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { formatPeso } from '../services/id';
import {
  getCachedPaymentQrConfig,
  getPaymentQrConfig,
  type PaymentQrConfig,
} from '../services/paymentQrService';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError } from '../utils/haptics';
import {
  BottomSheet,
  SheetPrimaryButton,
  SheetQuietButton,
} from './BottomSheet';
import { PaymentQrSetupModal } from './PaymentQrSetupModal';

export interface QrPaymentModalProps {
  visible: boolean;
  amountDue: number;
  onCancel: () => void;
  onPaymentReceived: () => Promise<void>;
  onQrConfigChanged?: (config: PaymentQrConfig | null) => void;
}

export function QrPaymentModal({
  visible,
  amountDue,
  onCancel,
  onPaymentReceived,
  onQrConfigChanged,
}: QrPaymentModalProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [qrConfig, setQrConfig] = useState<PaymentQrConfig | null>(
    () => getCachedPaymentQrConfig() ?? null
  );
  const [setupOpen, setSetupOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getPaymentQrConfig(db)
      .then((loaded) => {
        if (!cancelled) {
          setQrConfig(loaded);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [db, visible]);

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

  const hasQr = Boolean(qrConfig?.imageUri);

  return (
    <>
      <BottomSheet
        visible={visible}
        title="QR Payment"
        dismissible={!submitting}
        onClose={onCancel}
        footer={
          hasQr ? (
            <>
              <SheetPrimaryButton
                label="Paid"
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
          ) : (
            <>
              <SheetPrimaryButton
                label="Set Up QR"
                onPress={() => setSetupOpen(true)}
              />
              <SheetQuietButton label="Cancel" onPress={onCancel} />
            </>
          )
        }
      >
        <View style={styles.body}>
          <View style={styles.amountHeader}>
            <Text style={styles.amountValue}>{formatPeso(amountDue)}</Text>
            {hasQr && qrConfig ? (
              <Text style={styles.providerLine} numberOfLines={1}>
                {qrConfig.accountName
                  ? `${qrConfig.provider} · ${qrConfig.accountName}`
                  : qrConfig.provider}
              </Text>
            ) : (
              <Text style={styles.walletsLine}>GCash · Maya · QRPh</Text>
            )}
          </View>

          {hasQr && qrConfig ? (
            <>
              <View style={styles.qrWhiteCard}>
                <Image
                  source={{ uri: qrConfig.imageUri }}
                  style={styles.qrImage}
                  resizeMode="contain"
                  fadeDuration={0}
                />
              </View>

              {qrConfig.accountNumber ? (
                <Text style={styles.accountNumberText} numberOfLines={1}>
                  {qrConfig.accountNumber}
                </Text>
              ) : null}

              <Text style={styles.caption}>
                Check payment before tapping Paid.
              </Text>
            </>
          ) : (
            <View style={styles.emptyQrBox}>
              <MaterialCommunityIcons
                name="qrcode-plus"
                size={36}
                color={theme.sheetAccent}
              />
              <Text style={styles.emptyQrTitle}>No payment QR set up yet</Text>
              <Text style={styles.emptyQrDesc}>
                Upload your store&apos;s GCash, Maya, or QRPh image once to
                accept QR payments offline.
              </Text>
            </View>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        </View>
      </BottomSheet>

      <PaymentQrSetupModal
        visible={setupOpen}
        initialConfig={qrConfig}
        onClose={() => setSetupOpen(false)}
        onSaved={(nextConfig) => {
          setQrConfig(nextConfig);
          onQrConfigChanged?.(nextConfig);
        }}
      />
    </>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    body: {
      alignItems: 'center',
      gap: 14,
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
      fontVariant: ['tabular-nums'],
    },
    providerLine: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.sheetAccent,
    },
    walletsLine: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    qrWhiteCard: {
      backgroundColor: '#FFFFFF',
      padding: 14,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: '#E2E8F0',
      alignSelf: 'center',
    },
    qrImage: {
      width: 212,
      height: 212,
    },
    accountNumberText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
      fontVariant: ['tabular-nums'],
    },
    emptyQrBox: {
      width: '100%',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 22,
      paddingHorizontal: 18,
      borderRadius: 16,
      backgroundColor: theme.sheetInputBg,
    },
    emptyQrTitle: {
      fontSize: 15,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
      textAlign: 'center',
    },
    emptyQrDesc: {
      fontSize: 13,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      textAlign: 'center',
      lineHeight: 19,
      maxWidth: 260,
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
