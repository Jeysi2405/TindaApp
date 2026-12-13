import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
  type BarcodeType,
} from 'expo-camera';
import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { DARK_THEME } from '../theme/colors';
import { FONTS } from '../theme/typography';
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

export function BarcodeScannerModal({
  visible,
  title = 'Scan Barcode',
  subtitle = 'Point camera at a barcode',
  onClose,
  onBarcodeDetected,
}: BarcodeScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const lastScanRef = useRef<{ data: string; at: number }>({
    data: '',
    at: 0,
  });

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
      <View style={styles.screen}>
        <View style={styles.topBar}>
          <View style={styles.topBarText}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <ScalePressable
            scaleTo={0.94}
            haptic="tap"
            contentStyle={styles.closeBtn}
            onPress={handleClose}
            accessibilityRole="button"
          >
            <Text style={styles.closeBtnText}>Close</Text>
          </ScalePressable>
        </View>

        <View style={styles.cameraArea}>
          {!permission ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionText}>Opening camera...</Text>
            </View>
          ) : !permission.granted ? (
            <View style={styles.permissionBox}>
              <Text style={styles.permissionTitle}>Allow Camera</Text>
              <Text style={styles.permissionText}>
                Turn on camera to scan barcodes, or type the code below.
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
                <Text style={styles.grantBtnText}>Allow Camera</Text>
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
                <Text style={styles.torchBtnText}>
                  {torchOn ? 'Light On' : 'Light Off'}
                </Text>
              </ScalePressable>
            </View>
          )}
        </View>

        <View style={styles.manualBox}>
          <Text style={styles.manualLabel}>Or type barcode:</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              placeholder="e.g. 4807770270017"
              placeholderTextColor={DARK_THEME.textMuted}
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
                !manualCode.trim() && styles.manualSubmitDisabled,
              ]}
              disabled={!manualCode.trim()}
              onPress={handleManualSubmit}
            >
              <Text style={styles.manualSubmitText}>Find</Text>
            </ScalePressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 44,
    paddingBottom: 14,
    backgroundColor: DARK_THEME.background,
    borderBottomWidth: 1,
    borderBottomColor: DARK_THEME.border,
  },
  topBarText: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    color: DARK_THEME.textPrimary,
    fontSize: 18,
    fontFamily: FONTS.bold,
  },
  subtitle: {
    color: DARK_THEME.textSecondary,
    fontSize: 12,
    fontFamily: FONTS.regular,
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 42,
    justifyContent: 'center',
  },
  closeBtnText: {
    color: DARK_THEME.textPrimary,
    fontFamily: FONTS.bold,
    fontSize: 13,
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
    borderWidth: 3,
    borderColor: DARK_THEME.accentBright,
    backgroundColor: 'rgba(255, 99, 22, 0.12)',
  },
  reticleHint: {
    color: DARK_THEME.textPrimary,
    backgroundColor: 'rgba(14, 11, 9, 0.82)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    overflow: 'hidden',
  },
  torchBtn: {
    backgroundColor: 'rgba(23, 19, 16, 0.9)',
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    minHeight: 44,
    justifyContent: 'center',
  },
  torchBtnActive: {
    backgroundColor: DARK_THEME.accentDeep,
    borderColor: DARK_THEME.accentBright,
  },
  torchBtnText: {
    color: DARK_THEME.textPrimary,
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  permissionBox: {
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  permissionTitle: {
    color: DARK_THEME.textPrimary,
    fontSize: 18,
    fontFamily: FONTS.bold,
  },
  permissionText: {
    color: DARK_THEME.textSecondary,
    fontSize: 13,
    fontFamily: FONTS.regular,
    textAlign: 'center',
    lineHeight: 20,
  },
  grantBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 6,
  },
  grantBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  manualBox: {
    backgroundColor: DARK_THEME.surface,
    borderTopWidth: 1,
    borderTopColor: DARK_THEME.border,
    padding: 16,
    paddingBottom: 24,
    gap: 8,
  },
  manualLabel: {
    color: DARK_THEME.textSecondary,
    fontSize: 12,
    fontFamily: FONTS.semiBold,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    backgroundColor: DARK_THEME.surfaceSubtle,
    color: DARK_THEME.textPrimary,
    borderWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  manualSubmitBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    borderRadius: 12,
    paddingHorizontal: 18,
    justifyContent: 'center',
    minHeight: 46,
  },
  manualSubmitDisabled: {
    backgroundColor: DARK_THEME.surfaceElevated,
    opacity: 0.6,
  },
  manualSubmitText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
});
