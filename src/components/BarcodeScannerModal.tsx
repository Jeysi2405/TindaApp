import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
  type BarcodeType,
} from 'expo-camera';
import React, { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import { hapticSelect } from '../utils/haptics';
import { ScalePressable } from './Motion';

export interface BarcodeScannerModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onBarcodeDetected: (barcode: string) => void;
}

const RETAIL_BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'qr',
];

const TOP_INSET =
  Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) : 48;

export function BarcodeScannerModal({
  visible,
  title = 'Scan Barcode',
  subtitle,
  onClose,
  onBarcodeDetected,
}: BarcodeScannerModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const lastScanRef = useRef<{ data: string; at: number }>({
    data: '',
    at: 0,
  });

  const canFind = manualCode.trim().length > 0;

  const handleBarCodeScanned = (result: BarcodeScanningResult) => {
    const code = result.data?.trim();
    if (!code) {
      return;
    }

    const now = Date.now();
    if (
      lastScanRef.current.data === code &&
      now - lastScanRef.current.at < 1500
    ) {
      return;
    }

    lastScanRef.current = { data: code, at: now };
    setTorchOn(false);
    onBarcodeDetected(code);
  };

  const handleManualSubmit = () => {
    const trimmed = manualCode.trim();
    if (!trimmed) {
      return;
    }
    setManualCode('');
    setTorchOn(false);
    onBarcodeDetected(trimmed);
  };

  const handleClose = () => {
    setTorchOn(false);
    setManualCode('');
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <View style={styles.topBarText}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.closeIconBtn,
              pressed && styles.closeIconBtnPressed,
            ]}
            onPress={() => {
              hapticSelect();
              handleClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
          >
            <MaterialCommunityIcons
              name="close"
              size={24}
              color={theme.textPrimary}
            />
          </Pressable>
        </View>

        <View style={styles.cameraArea}>
          {!permission ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionText}>Opening camera...</Text>
            </View>
          ) : !permission.granted ? (
            <View style={styles.permissionBox}>
              <MaterialCommunityIcons
                name="camera-outline"
                size={44}
                color={theme.textSecondary}
              />
              <Text style={styles.permissionTitle}>Camera access needed</Text>
              <Text style={styles.permissionText}>
                Allow camera access to scan barcodes, or enter a code below.
              </Text>
              <ScalePressable
                scaleTo={0.96}
                haptic="tap"
                contentStyle={styles.grantBtn}
                onPress={() => {
                  requestPermission().catch((err) => {
                    console.error('Camera permission error:', err);
                  });
                }}
              >
                <Text style={styles.grantBtnText}>Enable Camera</Text>
              </ScalePressable>
            </View>
          ) : (
            <View style={styles.cameraContainer}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torchOn}
                barcodeScannerSettings={{
                  barcodeTypes: RETAIL_BARCODE_TYPES,
                }}
                onBarcodeScanned={handleBarCodeScanned}
              />
              <View style={styles.reticleOverlay} pointerEvents="none">
                <View style={styles.reticleBox} />
                <Text style={styles.reticleHint}>Place barcode in box</Text>
              </View>

              <ScalePressable
                scaleTo={0.94}
                haptic="select"
                contentStyle={[
                  styles.torchBtn,
                  torchOn && styles.torchBtnActive,
                ]}
                onPress={() => setTorchOn((v) => !v)}
              >
                <MaterialCommunityIcons
                  name={torchOn ? 'flashlight' : 'flashlight-off'}
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.torchBtnText}>
                  {torchOn ? 'Light On' : 'Light Off'}
                </Text>
              </ScalePressable>
            </View>
          )}
        </View>

        <View style={styles.manualBox}>
          <Text style={styles.manualLabel}>Enter barcode manually</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="e.g. 4807770270017"
              placeholderTextColor={theme.textMuted}
              keyboardType="number-pad"
              value={manualCode}
              onChangeText={setManualCode}
              onSubmitEditing={handleManualSubmit}
              returnKeyType="done"
            />
            <ScalePressable
              scaleTo={0.95}
              haptic="tap"
              contentStyle={[
                styles.manualSubmitBtn,
                !canFind && styles.manualSubmitDisabled,
              ]}
              disabled={!canFind}
              onPress={handleManualSubmit}
            >
              <Text
                style={[
                  styles.manualSubmitText,
                  !canFind && styles.manualSubmitTextDisabled,
                ]}
              >
                Find
              </Text>
            </ScalePressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    paddingRight: 8,
    paddingTop: TOP_INSET + 4,
    paddingBottom: 8,
    backgroundColor: theme.isDark ? theme.surfaceSubtle : theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  topBarText: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    color: theme.textPrimary,
    fontSize: 19,
    fontFamily: FONTS.bold,
  },
  subtitle: {
    color: theme.textSecondary,
    fontSize: 12,
    fontFamily: FONTS.regular,
    marginTop: 2,
  },
  closeIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIconBtnPressed: {
    backgroundColor: theme.surfaceElevated,
  },
  cameraArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  cameraContainer: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 22,
  },
  reticleOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  reticleBox: {
    width: 260,
    height: 150,
    borderRadius: 16,
    borderWidth: 2.5,
    borderColor: theme.accent,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  reticleHint: {
    color: '#F8FAFC',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    fontSize: 12,
    fontFamily: FONTS.medium,
    overflow: 'hidden',
  },
  torchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(17, 17, 17, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    minHeight: 48,
  },
  torchBtnActive: {
    backgroundColor: theme.accentDeep,
    borderColor: theme.accent,
  },
  torchBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
    fontSize: 13,
  },
  permissionBox: {
    paddingHorizontal: 32,
    alignItems: 'center',
    gap: 10,
  },
  permissionTitle: {
    color: theme.textPrimary,
    fontSize: 18,
    fontFamily: FONTS.bold,
    marginTop: 4,
    textAlign: 'center',
  },
  permissionText: {
    color: theme.textSecondary,
    fontSize: 13,
    fontFamily: FONTS.regular,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  grantBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 24,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  grantBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  manualBox: {
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    gap: 8,
  },
  manualLabel: {
    color: theme.textSecondary,
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  manualInput: {
    flex: 1,
    backgroundColor: theme.surfaceSubtle,
    color: theme.textPrimary,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    minHeight: 48,
    fontSize: 15,
    fontFamily: FONTS.semiBold,
  },
  manualSubmitBtn: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  manualSubmitDisabled: {
    backgroundColor: theme.surfaceElevated,
  },
  manualSubmitText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  manualSubmitTextDisabled: {
    color: theme.textMuted,
  },
  });
}
