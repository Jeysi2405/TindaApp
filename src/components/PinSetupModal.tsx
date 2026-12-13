import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DARK_THEME } from '../theme/colors';

export interface PinSetupModalProps {
  visible: boolean;
  mode: 'enable' | 'disable';
  biometricAvailable: boolean;
  biometricLabel: string;
  onClose: () => void;
  onEnablePin: (pin: string, enableBiometrics: boolean) => Promise<void>;
  onDisablePin: (currentPin: string) => Promise<void>;
}

export function PinSetupModal({
  visible,
  mode,
  biometricAvailable,
  biometricLabel,
  onClose,
  onEnablePin,
  onDisablePin,
}: PinSetupModalProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [useBiometrics, setUseBiometrics] = useState(biometricAvailable);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const reset = () => {
    setPin('');
    setConfirmPin('');
    setErrorText(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async () => {
    if (!/^\d{4,6}$/.test(pin)) {
      setErrorText('Enter a 4 to 6 digit numeric PIN.');
      return;
    }

    if (mode === 'enable' && pin !== confirmPin) {
      setErrorText('PIN entries do not match.');
      return;
    }

    setSubmitting(true);
    setErrorText(null);
    try {
      if (mode === 'enable') {
        await onEnablePin(pin, biometricAvailable && useBiometrics);
      } else {
        await onDisablePin(pin);
      }
      reset();
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof Error ? err.message : 'Unable to update Owner PIN.'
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
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>
            {mode === 'enable'
              ? 'Set Owner PIN Lock'
              : 'Disable Owner PIN Lock'}
          </Text>
          <Text style={styles.subtitle}>
            {mode === 'enable'
              ? 'Protects Restock Analytics, Sales Ledger, and Settings with a salted local PIN hash. POS checkout stays fast.'
              : 'Enter your current Owner PIN to remove the lock.'}
          </Text>

          <Text style={styles.label}>
            {mode === 'enable' ? 'New PIN (4–6 digits)' : 'Current PIN'}
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            placeholder="••••"
            placeholderTextColor="#94A3B8"
            value={pin}
            onChangeText={(v) => {
              setPin(v.replace(/[^0-9]/g, ''));
              setErrorText(null);
            }}
          />

          {mode === 'enable' ? (
            <>
              <Text style={styles.label}>Confirm PIN</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••"
                placeholderTextColor="#94A3B8"
                value={confirmPin}
                onChangeText={(v) => {
                  setConfirmPin(v.replace(/[^0-9]/g, ''));
                  setErrorText(null);
                }}
              />

              {biometricAvailable ? (
                <Pressable
                  style={[
                    styles.bioToggle,
                    useBiometrics && styles.bioToggleActive,
                  ]}
                  onPress={() => setUseBiometrics((v) => !v)}
                >
                  <Text
                    style={[
                      styles.bioToggleText,
                      useBiometrics && styles.bioToggleTextActive,
                    ]}
                  >
                    {useBiometrics
                      ? `✓ Also allow ${biometricLabel} unlock`
                      : `Allow ${biometricLabel} unlock`}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <View style={styles.actions}>
            <Pressable style={styles.cancelBtn} onPress={handleClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[
                styles.confirmBtn,
                mode === 'disable' && styles.disableBtn,
                submitting && styles.disabledBtn,
              ]}
              disabled={submitting}
              onPress={() => {
                handleSubmit().catch(() => {});
              }}
            >
              <Text style={styles.confirmText}>
                {submitting
                  ? 'Saving…'
                  : mode === 'enable'
                    ? 'Enable Lock'
                    : 'Disable Lock'}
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
    backgroundColor: DARK_THEME.backdrop,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    padding: 18,
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: DARK_THEME.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    lineHeight: 18,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 6,
    color: DARK_THEME.textPrimary,
    backgroundColor: DARK_THEME.surfaceSubtle,
  },
  bioToggle: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    marginTop: 4,
  },
  bioToggleActive: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderColor: DARK_THEME.accent,
  },
  bioToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  bioToggleTextActive: {
    color: DARK_THEME.accentBright,
  },
  errorText: {
    color: DARK_THEME.dangerText,
    fontSize: 13,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: DARK_THEME.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disableBtn: {
    backgroundColor: DARK_THEME.dangerSolid,
  },
  disabledBtn: {
    backgroundColor: DARK_THEME.surfaceElevated,
    opacity: 0.6,
  },
  confirmText: {
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
