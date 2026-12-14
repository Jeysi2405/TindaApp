import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  PAYMENT_QR_PROVIDERS,
  clearPaymentQrConfig,
  savePaymentQrConfig,
  type PaymentQrConfig,
  type PaymentQrProvider,
} from '../services/paymentQrService';
import {
  deleteLocalQrImageAsync,
  pickAndSaveStoreQrImageAsync,
} from '../services/qrImageBridge';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticError, hapticSelect, hapticSuccess } from '../utils/haptics';
import { BottomSheet, SheetPrimaryButton } from './BottomSheet';
import { ConfirmSheet } from './ConfirmSheet';
import { ScalePressable } from './Motion';

export interface PaymentQrSetupModalProps {
  visible: boolean;
  initialConfig: PaymentQrConfig | null;
  onClose: () => void;
  onSaved: (config: PaymentQrConfig | null) => void;
}

export function PaymentQrSetupModal(props: PaymentQrSetupModalProps) {
  if (!props.visible) {
    return null;
  }
  return <PaymentQrSetupInner {...props} />;
}

function PaymentQrSetupInner({
  initialConfig,
  onClose,
  onSaved,
}: PaymentQrSetupModalProps) {
  const db = useSQLiteContext();
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [imageUri, setImageUri] = useState<string>(
    () => initialConfig?.imageUri ?? ''
  );
  const [provider, setProvider] = useState<PaymentQrProvider>(
    () => initialConfig?.provider ?? 'GCash'
  );
  const [accountName, setAccountName] = useState<string>(
    () => initialConfig?.accountName ?? ''
  );
  const [accountNumber, setAccountNumber] = useState<string>(
    () => initialConfig?.accountNumber ?? ''
  );
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(
    null
  );
  const pendingImageRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      // Clean up unsaved newly picked file if user cancelled without saving
      if (
        pendingImageRef.current &&
        pendingImageRef.current !== initialConfig?.imageUri
      ) {
        deleteLocalQrImageAsync(pendingImageRef.current).catch(() => {});
      }
    };
  }, [initialConfig?.imageUri]);

  const handlePickImage = async () => {
    if (picking || saving || removing) return;
    Keyboard.dismiss();
    setPicking(true);
    setErrorMessage(null);
    try {
      const previousUnsaved =
        pendingImageRef.current &&
        pendingImageRef.current !== initialConfig?.imageUri
          ? pendingImageRef.current
          : null;
      const nextUri = await pickAndSaveStoreQrImageAsync(previousUnsaved);
      if (nextUri) {
        pendingImageRef.current = nextUri;
        setImageUri(nextUri);
        hapticSuccess();
      }
    } catch (err) {
      hapticError();
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not open gallery.'
      );
    } finally {
      setPicking(false);
    }
  };

  const handleSave = async () => {
    if (saving || removing || picking) return;
    Keyboard.dismiss();
    if (!imageUri.trim()) {
      hapticError();
      setErrorMessage('Upload your payment QR image first.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    try {
      const previousSavedUri = initialConfig?.imageUri;
      const saved = await savePaymentQrConfig(db, {
        imageUri,
        provider,
        accountName,
        accountNumber,
      });
      pendingImageRef.current = null;
      if (previousSavedUri && previousSavedUri !== saved.imageUri) {
        deleteLocalQrImageAsync(previousSavedUri).catch(() => {});
      }
      hapticSuccess();
      onSaved(saved);
      onClose();
    } catch (err) {
      hapticError();
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save payment QR.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (removing || saving) return;
    setRemoving(true);
    setErrorMessage(null);
    try {
      const oldSaved = initialConfig?.imageUri;
      const oldPending = pendingImageRef.current;
      await clearPaymentQrConfig(db);
      pendingImageRef.current = null;
      await Promise.all([
        deleteLocalQrImageAsync(oldSaved),
        deleteLocalQrImageAsync(oldPending),
      ]);
      hapticSuccess();
      setConfirmRemoveOpen(false);
      onSaved(null);
      onClose();
    } catch (err) {
      hapticError();
      setConfirmRemoveOpen(false);
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not remove payment QR.'
      );
    } finally {
      setRemoving(false);
    }
  };

  const hasImage = imageUri.trim().length > 0;
  const trimmedName = accountName.trim();
  const trimmedNumber = accountNumber.trim();

  return (
    <>
      <BottomSheet
        visible
        title="Payment QR"
        dismissible={!saving && !removing && !picking}
        onClose={onClose}
        scrollViewRef={scrollViewRef}
        footer={
          <SheetPrimaryButton
            label="Save QR"
            disabled={!hasImage || picking || removing}
            loading={saving}
            onPress={() => {
              handleSave().catch(() => {});
            }}
          />
        }
      >
        <Pressable
          style={styles.formBody}
          onPress={Keyboard.dismiss}
          accessible={false}
        >
          {/* Live Preview or Upload CTA */}
          {hasImage ? (
            <View style={styles.previewSection}>
              <View style={styles.previewCard}>
                <View style={styles.previewMetaTop}>
                  <Text style={styles.previewProvider}>{provider}</Text>
                  {trimmedName ? (
                    <Text style={styles.previewName} numberOfLines={1}>
                      {trimmedName}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.qrWhiteFrame}>
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.qrPreviewImage}
                    resizeMode="contain"
                    fadeDuration={0}
                  />
                </View>

                {trimmedNumber ? (
                  <Text style={styles.previewNumber} numberOfLines={1}>
                    {trimmedNumber}
                  </Text>
                ) : null}
              </View>

              <View style={styles.imageActionsRow}>
                <ScalePressable
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.imageActionFlex}
                  contentStyle={styles.changeQrBtn}
                  disabled={picking || saving || removing}
                  onPress={() => {
                    handlePickImage().catch(() => {});
                  }}
                >
                  {picking ? (
                    <ActivityIndicator size="small" color={theme.sheetAccent} />
                  ) : (
                    <>
                      <MaterialCommunityIcons
                        name="image-edit-outline"
                        size={18}
                        color={theme.textPrimary}
                      />
                      <Text style={styles.changeQrText}>Change QR</Text>
                    </>
                  )}
                </ScalePressable>

                <ScalePressable
                  scaleTo={0.96}
                  haptic="tap"
                  style={styles.imageActionFlex}
                  contentStyle={styles.removeQrBtn}
                  disabled={picking || saving || removing}
                  onPress={() => {
                    Keyboard.dismiss();
                    if (initialConfig) {
                      setConfirmRemoveOpen(true);
                    } else {
                      deleteLocalQrImageAsync(pendingImageRef.current).catch(
                        () => {}
                      );
                      pendingImageRef.current = null;
                      setImageUri('');
                    }
                  }}
                >
                  <MaterialCommunityIcons
                    name="trash-can-outline"
                    size={18}
                    color={theme.dangerText}
                  />
                  <Text style={styles.removeQrText}>Remove QR</Text>
                </ScalePressable>
              </View>
            </View>
          ) : (
            <ScalePressable
              scaleTo={0.98}
              haptic="tap"
              contentStyle={styles.uploadBox}
              disabled={picking}
              onPress={() => {
                handlePickImage().catch(() => {});
              }}
              accessibilityRole="button"
              accessibilityLabel="Upload QR Image"
            >
              {picking ? (
                <ActivityIndicator size="small" color={theme.sheetAccent} />
              ) : (
                <MaterialCommunityIcons
                  name="qrcode-plus"
                  size={34}
                  color={theme.sheetAccent}
                />
              )}
              <Text style={styles.uploadTitle}>
                {picking ? 'Opening gallery...' : 'Upload QR Image'}
              </Text>
              <Text style={styles.uploadSub}>
                Pick your GCash, Maya, or QRPh screenshot from your phone. Saved
                100% offline.
              </Text>
            </ScalePressable>
          )}

          {/* Provider selector */}
          <View style={styles.field}>
            <Text style={styles.label}>Provider</Text>
            <View style={styles.providerRow}>
              {PAYMENT_QR_PROVIDERS.map((item) => {
                const active = provider === item;
                return (
                  <Pressable
                    key={item}
                    style={({ pressed }) => [
                      styles.providerChip,
                      active && styles.providerChipActive,
                      pressed && styles.providerChipPressed,
                    ]}
                    onPress={() => {
                      hapticSelect();
                      setProvider(item);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.providerChipText,
                        active && styles.providerChipTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Optional Account Name */}
          <View style={styles.field}>
            <Text style={styles.label}>Account Name (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Aling Nena Store"
              placeholderTextColor={theme.textMuted}
              value={accountName}
              maxLength={60}
              returnKeyType="next"
              onChangeText={(v) => {
                setAccountName(v);
                setErrorMessage(null);
              }}
            />
          </View>

          {/* Optional Account / Mobile Number */}
          <View style={styles.field}>
            <Text style={styles.label}>Account / Mobile Number (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 0917 123 4567"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              value={accountNumber}
              maxLength={32}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              onChangeText={(v) => {
                setAccountNumber(v);
                setErrorMessage(null);
              }}
            />
          </View>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}
        </Pressable>
      </BottomSheet>

      <ConfirmSheet
        visible={confirmRemoveOpen}
        title="Remove Payment QR?"
        message="Your saved QR image will be deleted from this phone. You can upload a new one anytime."
        confirmLabel="Remove QR"
        destructive
        loading={removing}
        onCancel={() => setConfirmRemoveOpen(false)}
        onConfirm={() => {
          handleConfirmRemove().catch(() => {});
        }}
      />
    </>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    formBody: {
      gap: 14,
      paddingBottom: 6,
    },
    previewSection: {
      gap: 10,
    },
    previewCard: {
      alignItems: 'center',
      backgroundColor: theme.sheetInputBg,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 10,
    },
    previewMetaTop: {
      alignItems: 'center',
      gap: 2,
    },
    previewProvider: {
      fontSize: 12,
      fontFamily: FONTS.bold,
      color: theme.sheetAccent,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    previewName: {
      fontSize: 14.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    qrWhiteFrame: {
      backgroundColor: '#FFFFFF',
      padding: 12,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: '#E2E8F0',
    },
    qrPreviewImage: {
      width: 172,
      height: 172,
    },
    previewNumber: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
      fontVariant: ['tabular-nums'],
    },
    imageActionsRow: {
      flexDirection: 'row',
      gap: 10,
    },
    imageActionFlex: {
      flex: 1,
    },
    changeQrBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      minHeight: 42,
      borderRadius: 12,
      backgroundColor: theme.sheetInputBg,
      paddingHorizontal: 12,
    },
    changeQrText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.textPrimary,
    },
    removeQrBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      minHeight: 42,
      borderRadius: 12,
      backgroundColor: theme.dangerBg,
      borderWidth: 1,
      borderColor: theme.dangerBorder,
      paddingHorizontal: 12,
    },
    removeQrText: {
      fontSize: 13.5,
      fontFamily: FONTS.semiBold,
      color: theme.dangerText,
    },
    uploadBox: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 24,
      paddingHorizontal: 20,
      borderRadius: 16,
      backgroundColor: theme.sheetInputBg,
      borderWidth: 1,
      borderColor: theme.sheetBorder,
      borderStyle: 'dashed',
    },
    uploadTitle: {
      fontSize: 15,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    uploadSub: {
      fontSize: 12.5,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      textAlign: 'center',
      lineHeight: 18,
      maxWidth: 260,
    },
    field: {
      gap: 6,
    },
    label: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    providerRow: {
      flexDirection: 'row',
      gap: 8,
    },
    providerChip: {
      flex: 1,
      minHeight: 38,
      borderRadius: 10,
      backgroundColor: theme.sheetInputBg,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    providerChipActive: {
      backgroundColor: theme.sheetAccent,
    },
    providerChipPressed: {
      opacity: 0.8,
    },
    providerChipText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    providerChipTextActive: {
      color: '#FFFFFF',
      fontFamily: FONTS.bold,
    },
    input: {
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      minHeight: 46,
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
      backgroundColor: theme.sheetInputBg,
    },
    errorText: {
      color: theme.dangerText,
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
    },
  });
}
