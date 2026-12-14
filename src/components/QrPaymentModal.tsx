import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatPeso } from '../services/id';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError, hapticSelect } from '../utils/haptics';
import { ScalePressable } from './Motion';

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
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignSelf: 'center',
  },
  matrix: {
    width: 165,
    height: 165,
    position: 'relative',
    justifyContent: 'space-between',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cell: {
    width: 10,
    height: 10,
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
    width: 38,
    height: 38,
    marginLeft: -19,
    marginTop: -19,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  centerLogo: {
    width: 32,
    height: 32,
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
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!submitting) onCancel();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <MaterialCommunityIcons
                name="qrcode-scan"
                size={20}
                color={theme.accent}
              />
              <Text style={styles.title}>Scan QR to Pay</Text>
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.closeBtn,
                pressed && styles.closeBtnPressed,
              ]}
              disabled={submitting}
              onPress={() => {
                hapticSelect();
                onCancel();
              }}
              accessibilityRole="button"
              accessibilityLabel="Close QR modal"
            >
              <MaterialCommunityIcons
                name="close"
                size={20}
                color={theme.textSecondary}
              />
            </Pressable>
          </View>

          <View style={styles.amountBox}>
            <Text style={styles.amountLabel}>AMOUNT DUE</Text>
            <Text style={styles.amountValue}>{formatPeso(amountDue)}</Text>
          </View>

          <StoreQrCodeGraphic />

          <View style={styles.badgesRow}>
            <View style={[styles.walletBadge, styles.gcashBadge]}>
              <Text style={styles.gcashText}>GCash</Text>
            </View>
            <View style={[styles.walletBadge, styles.mayaBadge]}>
              <Text style={styles.mayaText}>Maya</Text>
            </View>
            <View style={[styles.walletBadge, styles.qrphBadge]}>
              <Text style={styles.qrphText}>QRPh</Text>
            </View>
          </View>

          <View style={styles.noteBox}>
            <MaterialCommunityIcons
              name="shield-check-outline"
              size={16}
              color={theme.textSecondary}
            />
            <Text style={styles.noteText}>
              Verify payment confirmation on your e-wallet before tapping
              Payment Received.
            </Text>
          </View>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <View style={styles.actions}>
            <ScalePressable
              scaleTo={0.96}
              haptic="tap"
              style={styles.cancelWrap}
              contentStyle={styles.cancelBtn}
              disabled={submitting}
              onPress={onCancel}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </ScalePressable>

            <ScalePressable
              scaleTo={0.96}
              haptic="medium"
              style={styles.confirmWrap}
              contentStyle={[
                styles.confirmBtn,
                submitting && styles.confirmBtnDisabled,
              ]}
              disabled={submitting}
              onPress={() => {
                handleConfirm().catch(() => {});
              }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmText}>Payment Received</Text>
              )}
            </ScalePressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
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
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      fontSize: 18,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    closeBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeBtnPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    amountBox: {
      alignItems: 'center',
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      paddingVertical: 12,
      paddingHorizontal: 16,
      gap: 2,
    },
    amountLabel: {
      fontSize: 10.5,
      fontFamily: FONTS.bold,
      color: theme.textSecondary,
      letterSpacing: 0.8,
    },
    amountValue: {
      fontSize: 28,
      fontFamily: FONTS.extraBold,
      color: theme.accentBright,
    },
    badgesRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 8,
    },
    walletBadge: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
    },
    gcashBadge: {
      backgroundColor: 'rgba(0, 125, 254, 0.14)',
      borderColor: 'rgba(0, 125, 254, 0.36)',
    },
    gcashText: {
      fontSize: 11.5,
      fontFamily: FONTS.bold,
      color: '#3B82F6',
    },
    mayaBadge: {
      backgroundColor: 'rgba(16, 185, 129, 0.14)',
      borderColor: 'rgba(16, 185, 129, 0.36)',
    },
    mayaText: {
      fontSize: 11.5,
      fontFamily: FONTS.bold,
      color: theme.accentBright,
    },
    qrphBadge: {
      backgroundColor: theme.mlBg,
      borderColor: theme.mlBorder,
    },
    qrphText: {
      fontSize: 11.5,
      fontFamily: FONTS.bold,
      color: theme.mlText,
    },
    noteBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    noteText: {
      flex: 1,
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 17,
    },
    errorText: {
      fontSize: 12,
      fontFamily: FONTS.semiBold,
      color: theme.dangerText,
      textAlign: 'center',
    },
    actions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 2,
    },
    cancelWrap: {
      flex: 0.8,
    },
    confirmWrap: {
      flex: 1.4,
    },
    cancelBtn: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelText: {
      fontSize: 14,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    confirmBtn: {
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: theme.accent,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    confirmBtnDisabled: {
      opacity: 0.65,
    },
    confirmText: {
      fontSize: 14,
      fontFamily: FONTS.bold,
      color: '#FFFFFF',
    },
  });
}
