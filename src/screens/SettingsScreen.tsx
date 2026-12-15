import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  BottomSheet,
  ConfirmSheet,
  FadeSlideIn,
  FloatingToast,
  LegalModal,
  PaymentQrSetupModal,
  PinSetupModal,
  PulsingRadarIcon,
  SheetActionRow,
  SheetDivider,
  SheetInfoRow,
  SlidingSegmentedControl,
  SpotlightTarget,
  UpdateModal,
  type FloatingToastData,
  type LegalTabKey,
  type SegmentedOption,
} from '../components';
import { seedInitialProducts } from '../db';
import {
  APP_VERSION,
  checkForAppUpdatesManual,
  clearAllStoreData,
  disableOwnerPinLock,
  enableOwnerPinLock,
  generateStoreCsvSnapshot,
  getLastBackupMetadata,
  getLastUpdateCheckResult,
  getOwnerLockStatus,
  getPaymentQrConfig,
  recordLastBackupMetadata,
  refreshDemandForecasts,
  seedDemoSalesHistory,
  setBiometricUnlockEnabled,
  verifyStockIntegrity,
  type LocalBackupMetadata,
  type OwnerLockStatus,
  type PaymentQrConfig,
} from '../services';
import {
  getBiometricCapabilityAsync,
  type BiometricCapability,
} from '../services/biometricsBridge';
import {
  androidLiteRtBackend,
  exportCsvToDownloadsAsync,
  exportSqliteBackupToDownloadsAsync,
  getBackgroundForecastStatusAsync,
  scheduleBackgroundForecastAsync,
  triggerImmediateBackgroundForecastAsync,
  type BackgroundForecastStatus,
} from '../services/nativeLiteRtBridge';
import {
  FLOATING_TAB_CLEARANCE,
  type ThemeColors,
  type ThemeMode,
} from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { UpdateCheckResult } from '../types/models';
import {
  hapticError,
  hapticMedium,
  hapticSelect,
  hapticSuccess,
} from '../utils/haptics';

export interface SettingsScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
  onLockConfigChanged: () => void;
  onLockNow?: () => void;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const THEME_OPTIONS: readonly SegmentedOption<ThemeMode>[] = [
  { key: 'dark', label: 'Dark', icon: 'weather-night' },
  { key: 'light', label: 'Light', icon: 'weather-sunny' },
];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Not yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUpdateMessage(result: UpdateCheckResult): string {
  if (result.status === 'OFFLINE_OR_UNREACHABLE') {
    return 'No internet. Try again.';
  }
  if (result.status === 'UP_TO_DATE') {
    return 'App is up to date.';
  }
  return result.message;
}

function BareRowIcon({
  name,
  color,
  styles,
}: {
  name: IconName;
  color?: string;
  styles: ReturnType<typeof createStyles>;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={styles.iconSlot}>
      <MaterialCommunityIcons
        name={name}
        size={22}
        color={color ?? theme.textSecondary}
      />
    </View>
  );
}

export function SettingsScreen({
  refreshSignal,
  onDataMutated,
  onLockConfigChanged,
  onLockNow,
}: SettingsScreenProps) {
  const db = useSQLiteContext();
  const { theme, mode, setThemeMode } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [workerStatus, setWorkerStatus] =
    useState<BackgroundForecastStatus | null>(null);
  const [issueCount, setIssueCount] = useState(0);
  const [lastUpdateCheck, setLastUpdateCheck] =
    useState<UpdateCheckResult | null>(null);
  const [showUpdateStatus, setShowUpdateStatus] = useState(false);
  const [lockStatus, setLockStatus] = useState<OwnerLockStatus>({
    enabled: false,
    biometricEnabled: false,
    pinLength: 4,
    updatedAt: null,
  });
  const [biometrics, setBiometrics] = useState<BiometricCapability>({
    hasHardware: false,
    isEnrolled: false,
    available: false,
    label: 'Biometrics',
  });
  const [lastBackup, setLastBackup] = useState<LocalBackupMetadata | null>(
    null
  );
  const [paymentQr, setPaymentQr] = useState<PaymentQrConfig | null>(null);
  const [qrSetupVisible, setQrSetupVisible] = useState(false);
  const [legalVisible, setLegalVisible] = useState(false);
  const [legalInitialTab, setLegalInitialTab] = useState<LegalTabKey>('terms');
  const [pinModalMode, setPinModalMode] = useState<'enable' | 'disable' | null>(
    null
  );
  const [backupSheetVisible, setBackupSheetVisible] = useState(false);
  const [appInfoVisible, setAppInfoVisible] = useState(false);
  const [demoConfirmVisible, setDemoConfirmVisible] = useState(false);
  const [clearConfirmVisible, setClearConfirmVisible] = useState(false);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [refreshingTips, setRefreshingTips] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [clearingData, setClearingData] = useState(false);
  const [exportingType, setExportingType] = useState<'db' | 'csv' | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [toast, setToast] = useState<FloatingToastData | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, tone: 'ok' | 'error' = 'ok') => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, tone });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3400);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getBackgroundForecastStatusAsync(),
      verifyStockIntegrity(db),
      getLastUpdateCheckResult(db),
      getOwnerLockStatus(db),
      getBiometricCapabilityAsync(),
      getLastBackupMetadata(db),
      getPaymentQrConfig(db),
    ])
      .then(
        ([
          status,
          integrity,
          savedUpdateCheck,
          ownerLock,
          bioCap,
          backupMeta,
          qrCfg,
        ]) => {
          if (!cancelled) {
            setWorkerStatus(status);
            setIssueCount(integrity.filter((r) => r.drift !== 0).length);
            setLastUpdateCheck(savedUpdateCheck);
            setLockStatus(ownerLock);
            setBiometrics(bioCap);
            setLastBackup(backupMeta);
            setPaymentQr(qrCfg);
          }
        }
      )
      .catch((err) => {
        console.error('Failed to load settings status:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [db, refreshSignal]);

  const handleEnablePin = useCallback(
    async (pin: string, enableBio: boolean) => {
      const updated = await enableOwnerPinLock(db, pin, enableBio);
      setLockStatus(updated);
      onLockConfigChanged();
      hapticSuccess();
      showToast('App Lock turned on');
    },
    [db, onLockConfigChanged, showToast]
  );

  const handleDisablePin = useCallback(
    async (currentPin: string) => {
      const updated = await disableOwnerPinLock(db, currentPin);
      setLockStatus(updated);
      onLockConfigChanged();
      hapticSuccess();
      showToast('App Lock turned off');
    },
    [db, onLockConfigChanged, showToast]
  );

  const handleToggleBiometrics = useCallback(async () => {
    hapticSelect();
    try {
      const updated = await setBiometricUnlockEnabled(
        db,
        !lockStatus.biometricEnabled
      );
      setLockStatus(updated);
      onLockConfigChanged();
    } catch (err) {
      hapticError();
      showToast(
        err instanceof Error ? err.message : 'Could not change setting.',
        'error'
      );
    }
  }, [db, lockStatus.biometricEnabled, onLockConfigChanged, showToast]);

  const handleExportFullBackup = useCallback(async () => {
    setExportingType('db');
    setBackupError(null);
    try {
      const exported = await exportSqliteBackupToDownloadsAsync();
      const meta: LocalBackupMetadata = {
        format: 'SQLITE_DB',
        fileName: exported.fileName,
        locationLabel: exported.locationLabel,
        bytesWritten: exported.bytesWritten,
        exportedAt: exported.exportedAt,
      };
      await recordLastBackupMetadata(db, meta);
      setLastBackup(meta);
      setBackupSheetVisible(false);
      hapticSuccess();
      showToast(`Backup saved (${formatBytes(exported.bytesWritten)})`);
    } catch (err) {
      hapticError();
      setBackupError(
        err instanceof Error ? err.message : 'Could not save backup.'
      );
    } finally {
      setExportingType(null);
    }
  }, [db, showToast]);

  const handleExportCsvBackup = useCallback(async () => {
    setExportingType('csv');
    setBackupError(null);
    try {
      const bundle = await generateStoreCsvSnapshot(db);
      const exported = await exportCsvToDownloadsAsync(
        bundle.fileName,
        bundle.csvContent
      );
      const meta: LocalBackupMetadata = {
        format: 'CSV',
        fileName: exported.fileName,
        locationLabel: exported.locationLabel,
        bytesWritten: exported.bytesWritten,
        exportedAt: exported.exportedAt,
      };
      await recordLastBackupMetadata(db, meta);
      setLastBackup(meta);
      setBackupSheetVisible(false);
      hapticSuccess();
      showToast('Spreadsheet saved to Downloads');
    } catch (err) {
      hapticError();
      setBackupError(
        err instanceof Error ? err.message : 'Could not save file.'
      );
    } finally {
      setExportingType(null);
    }
  }, [db, showToast]);

  const handleManualUpdateCheck = useCallback(async () => {
    setCheckingUpdates(true);
    try {
      const result = await checkForAppUpdatesManual(db, {
        currentVersion: APP_VERSION,
      });
      setLastUpdateCheck(result);
      setShowUpdateStatus(true);
      if (result.status === 'UPDATE_AVAILABLE') {
        hapticSuccess();
        setUpdateModalVisible(true);
      } else if (result.status === 'UP_TO_DATE') {
        hapticSelect();
      }
    } catch {
      setLastUpdateCheck({
        status: 'OFFLINE_OR_UNREACHABLE',
        currentVersion: APP_VERSION,
        latestVersion: null,
        updateAvailable: false,
        checkedAt: new Date().toISOString(),
        message: 'No internet. Try again.',
      });
      setShowUpdateStatus(true);
    } finally {
      setCheckingUpdates(false);
    }
  }, [db]);

  const handleRefreshRestockTips = useCallback(async () => {
    setRefreshingTips(true);
    try {
      await scheduleBackgroundForecastAsync(6);
      await triggerImmediateBackgroundForecastAsync();
      await refreshDemandForecasts(db, { backend: androidLiteRtBackend });
      const status = await getBackgroundForecastStatusAsync();
      setWorkerStatus(status);
      onDataMutated();
      hapticSuccess();
      showToast('Restock list updated');
    } catch (err) {
      hapticError();
      showToast(
        err instanceof Error ? err.message : 'Could not refresh.',
        'error'
      );
    } finally {
      setRefreshingTips(false);
    }
  }, [db, onDataMutated, showToast]);

  const handleLoadSampleSales = useCallback(async () => {
    setLoadingSample(true);
    try {
      const seededItems = await seedInitialProducts(db);
      const seededSales = await seedDemoSalesHistory(db);
      await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      onDataMutated();
      setDemoConfirmVisible(false);
      setAppInfoVisible(false);
      hapticSuccess();
      showToast(
        seededItems > 0 || seededSales.salesCreated > 0
          ? 'Demo data added'
          : 'Demo data already loaded'
      );
    } catch (err) {
      hapticError();
      setDemoConfirmVisible(false);
      showToast(
        err instanceof Error ? err.message : 'Could not load demo data.',
        'error'
      );
    } finally {
      setLoadingSample(false);
    }
  }, [db, onDataMutated, showToast]);

  const handleClearAllData = useCallback(async () => {
    setClearingData(true);
    try {
      await clearAllStoreData(db);
      onDataMutated();
      setClearConfirmVisible(false);
      setAppInfoVisible(false);
      hapticSuccess();
      showToast('All store data cleared');
    } catch (err) {
      hapticError();
      setClearConfirmVisible(false);
      showToast(
        err instanceof Error ? err.message : 'Could not clear store data.',
        'error'
      );
    } finally {
      setClearingData(false);
    }
  }, [db, onDataMutated, showToast]);

  const showBiometricRow = lockStatus.enabled && biometrics.available;

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* GENERAL */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>GENERAL</Text>
          <View style={styles.group}>
            <SpotlightTarget id="settings-theme">
              <View style={styles.themeRow}>
                <View style={styles.themeRowLeft}>
                  <BareRowIcon
                    name={mode === 'dark' ? 'weather-night' : 'weather-sunny'}
                    color={mode === 'dark' ? theme.brandAmber : theme.accent}
                    styles={styles}
                  />
                  <Text style={styles.rowTitle}>Theme</Text>
                </View>
                <View style={styles.themeToggleWrap}>
                  <SlidingSegmentedControl
                    options={THEME_OPTIONS}
                    selectedKey={mode}
                    accentThumb
                    onSelect={setThemeMode}
                  />
                </View>
              </View>
            </SpotlightTarget>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                hapticSelect();
                setQrSetupVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Payment QR"
            >
              <BareRowIcon name="qrcode" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>Payment QR</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {paymentQr?.imageUri
                    ? paymentQr.accountName
                      ? `${paymentQr.provider} · ${paymentQr.accountName}`
                      : `${paymentQr.provider} saved`
                    : 'Add GCash, Maya or QRPh'}
                </Text>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={theme.textMuted}
              />
            </Pressable>

            <View style={styles.divider} />

            <SpotlightTarget id="settings-lock">
              <Pressable
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={() => {
                  hapticSelect();
                  setPinModalMode(lockStatus.enabled ? 'disable' : 'enable');
                }}
                accessibilityRole="switch"
                accessibilityState={{ checked: lockStatus.enabled }}
                accessibilityLabel="App Lock"
              >
                <BareRowIcon name="lock-outline" styles={styles} />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.rowTitle}>App Lock</Text>
                </View>
                <Switch
                  value={lockStatus.enabled}
                  onValueChange={() => {
                    hapticSelect();
                    setPinModalMode(lockStatus.enabled ? 'disable' : 'enable');
                  }}
                  trackColor={{
                    false: theme.borderStrong,
                    true: theme.accentDeep,
                  }}
                  thumbColor={
                    lockStatus.enabled
                      ? theme.accentBright
                      : theme.textSecondary
                  }
                  ios_backgroundColor={theme.borderStrong}
                  accessibilityLabel="App Lock"
                />
              </Pressable>
            </SpotlightTarget>

            {showBiometricRow ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() => {
                    handleToggleBiometrics().catch(() => {});
                  }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: lockStatus.biometricEnabled }}
                  accessibilityLabel={biometrics.label}
                >
                  <BareRowIcon name="fingerprint" styles={styles} />
                  <View style={styles.rowTextBlock}>
                    <Text style={styles.rowTitle}>{biometrics.label}</Text>
                  </View>
                  <Switch
                    value={lockStatus.biometricEnabled}
                    onValueChange={() => {
                      handleToggleBiometrics().catch(() => {});
                    }}
                    trackColor={{
                      false: theme.borderStrong,
                      true: theme.accentDeep,
                    }}
                    thumbColor={
                      lockStatus.biometricEnabled
                        ? theme.accentBright
                        : theme.textSecondary
                    }
                    ios_backgroundColor={theme.borderStrong}
                    accessibilityLabel={biometrics.label}
                  />
                </Pressable>
              </>
            ) : null}

            {lockStatus.enabled && onLockNow ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() => {
                    hapticMedium();
                    onLockNow();
                  }}
                  accessibilityRole="button"
                >
                  <BareRowIcon
                    name="shield-lock-outline"
                    color={theme.accentBright}
                    styles={styles}
                  />
                  <View style={styles.rowTextBlock}>
                    <Text style={styles.accentRowTitle}>Lock Now</Text>
                  </View>
                  <MaterialCommunityIcons
                    name="chevron-right"
                    size={20}
                    color={theme.accentBright}
                  />
                </Pressable>
              </>
            ) : null}
          </View>
        </View>

        {/* DATA */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>DATA</Text>
          <View style={styles.group}>
            <SpotlightTarget id="settings-backup">
              <Pressable
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={() => {
                  hapticSelect();
                  setBackupError(null);
                  setBackupSheetVisible(true);
                }}
                accessibilityRole="button"
              >
                <BareRowIcon name="content-save-outline" styles={styles} />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.rowTitle}>Backup</Text>
                  <Text style={styles.rowSubtitle} numberOfLines={1}>
                    {lastBackup
                      ? `Saved ${formatShortDate(lastBackup.exportedAt)}`
                      : 'Save to phone'}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={20}
                  color={theme.textMuted}
                />
              </Pressable>
            </SpotlightTarget>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [
                styles.row,
                pressed && !refreshingTips && styles.rowPressed,
              ]}
              disabled={refreshingTips}
              onPress={() => {
                hapticSelect();
                handleRefreshRestockTips().catch(() => {});
              }}
              accessibilityRole="button"
            >
              <BareRowIcon name="refresh" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>Refresh Restock</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {workerStatus?.lastCompletedAt
                    ? formatShortDate(workerStatus.lastCompletedAt)
                    : 'Not yet'}
                </Text>
              </View>
              {refreshingTips ? (
                <ActivityIndicator size="small" color={theme.accentBright} />
              ) : (
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={20}
                  color={theme.textMuted}
                />
              )}
            </Pressable>
          </View>
        </View>

        {/* APP */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>APP</Text>
          <View style={styles.group}>
            <SpotlightTarget id="settings-update">
              <Pressable
                style={({ pressed }) => [
                  styles.row,
                  pressed && !checkingUpdates && styles.rowPressed,
                ]}
                disabled={checkingUpdates}
                onPress={() => {
                  hapticSelect();
                  handleManualUpdateCheck().catch(() => {});
                }}
                accessibilityRole="button"
              >
                <BareRowIcon name="download-circle-outline" styles={styles} />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.rowTitle}>Check Update</Text>
                </View>
                {checkingUpdates ? (
                  <PulsingRadarIcon size={20} />
                ) : (
                  <View style={styles.rightAccessory}>
                    <Text style={styles.rightValue}>v{APP_VERSION}</Text>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={20}
                      color={theme.textMuted}
                    />
                  </View>
                )}
              </Pressable>
            </SpotlightTarget>

            {showUpdateStatus && lastUpdateCheck ? (
              <FadeSlideIn offsetY={-4} duration={160}>
                <Pressable
                  style={styles.inlineStatusBar}
                  disabled={lastUpdateCheck.status !== 'UPDATE_AVAILABLE'}
                  onPress={() => setUpdateModalVisible(true)}
                >
                  <Text
                    style={[
                      styles.inlineStatusText,
                      lastUpdateCheck.status === 'UPDATE_AVAILABLE'
                        ? styles.statusAccent
                        : lastUpdateCheck.status === 'UP_TO_DATE'
                          ? styles.statusOk
                          : styles.statusMuted,
                    ]}
                  >
                    {formatUpdateMessage(lastUpdateCheck)}
                    {lastUpdateCheck.status === 'UPDATE_AVAILABLE'
                      ? ' Tap to update ›'
                      : ''}
                  </Text>
                </Pressable>
              </FadeSlideIn>
            ) : null}

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                hapticSelect();
                setLegalInitialTab('terms');
                setLegalVisible(true);
              }}
              accessibilityRole="button"
            >
              <BareRowIcon name="file-document-outline" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>Legal</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  Terms, Privacy & Disclaimers
                </Text>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={theme.textMuted}
              />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                hapticSelect();
                setAppInfoVisible(true);
              }}
              accessibilityRole="button"
            >
              <BareRowIcon name="information-outline" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>App Info</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {issueCount === 0
                    ? `All good · v${APP_VERSION}`
                    : `${issueCount} alerts · v${APP_VERSION}`}
                </Text>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={theme.textMuted}
              />
            </Pressable>
          </View>
        </View>

        {/* Subtle non-intrusive legal agreement footer */}
        <Pressable
          style={({ pressed }) => [
            styles.legalFooterBtn,
            pressed && styles.legalFooterPressed,
          ]}
          onPress={() => {
            hapticSelect();
            setLegalInitialTab('privacy');
            setLegalVisible(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Terms and Privacy Policy"
        >
          <Text style={styles.legalFooterText}>
            By using TindaPOS, you agree to our{' '}
            <Text style={styles.legalFooterLink}>Terms & Privacy Policy</Text>.
          </Text>
        </Pressable>
      </ScrollView>

      {/* Sleek slide-up / fade-out status toast above nav bar */}
      <FloatingToast toast={toast} onDismiss={() => setToast(null)} />

      {/* Store Payment QR Setup Sheet */}
      <PaymentQrSetupModal
        visible={qrSetupVisible}
        initialConfig={paymentQr}
        onClose={() => setQrSetupVisible(false)}
        onSaved={(nextConfig) => {
          setPaymentQr(nextConfig);
          showToast(
            nextConfig ? 'Payment QR saved' : 'Payment QR removed',
            'ok'
          );
        }}
      />

      {/* Legal Documents Sheet (Terms, Privacy, Disclaimers) */}
      <LegalModal
        visible={legalVisible}
        initialTab={legalInitialTab}
        onClose={() => setLegalVisible(false)}
      />

      {/* App Lock Bottom Sheet */}
      <PinSetupModal
        visible={pinModalMode !== null}
        mode={pinModalMode ?? 'enable'}
        biometricAvailable={biometrics.available}
        biometricLabel={biometrics.label}
        onClose={() => setPinModalMode(null)}
        onEnablePin={handleEnablePin}
        onDisablePin={handleDisablePin}
      />

      {/* App Update Bottom Sheet */}
      <UpdateModal
        visible={updateModalVisible}
        updateInfo={lastUpdateCheck}
        onClose={() => setUpdateModalVisible(false)}
      />

      {/* Backup Bottom Sheet */}
      <BottomSheet
        visible={backupSheetVisible}
        title="Backup"
        dismissible={exportingType === null}
        onClose={() => setBackupSheetVisible(false)}
      >
        <Text style={styles.sheetStatusLine}>
          {lastBackup
            ? `Saved ${lastBackup.format === 'SQLITE_DB' ? '.db' : '.csv'} · ${formatBytes(lastBackup.bytesWritten)} · ${formatShortDate(lastBackup.exportedAt)}`
            : 'Saves to Downloads/TindaPOS'}
        </Text>

        <SheetDivider />

        <SheetActionRow
          icon="database-export-outline"
          title="Full Copy (.db)"
          subtitle="All store data"
          loading={exportingType === 'db'}
          disabled={exportingType !== null}
          onPress={() => {
            handleExportFullBackup().catch(() => {});
          }}
        />

        <SheetDivider insetLeft={38} />

        <SheetActionRow
          icon="file-delimited-outline"
          title="Spreadsheet (.csv)"
          subtitle="Open in Excel or Sheets"
          loading={exportingType === 'csv'}
          disabled={exportingType !== null}
          onPress={() => {
            handleExportCsvBackup().catch(() => {});
          }}
        />

        {backupError ? (
          <Text style={styles.sheetErrorText}>{backupError}</Text>
        ) : null}
      </BottomSheet>

      {/* App Info & Diagnostics Bottom Sheet */}
      <BottomSheet
        visible={appInfoVisible}
        title="App Info"
        onClose={() => setAppInfoVisible(false)}
      >
        <SheetInfoRow label="Version" value={`v${APP_VERSION}`} />
        <SheetDivider />
        <SheetInfoRow label="Storage" value="Local SQLite" />
        <SheetDivider />
        <SheetInfoRow
          label="Stock Check"
          value={issueCount === 0 ? 'All good' : `${issueCount} alerts`}
          valueTone={issueCount === 0 ? 'ok' : 'warn'}
        />
        <SheetDivider />
        <SheetInfoRow
          label="Last Forecast"
          value={formatShortDate(workerStatus?.lastCompletedAt)}
        />
        <SheetDivider />
        <SheetActionRow
          icon="database-plus-outline"
          iconColor={theme.sheetAccent}
          title="Load Demo Data"
          subtitle="Add 15 sample items & 21 days of sales"
          loading={loadingSample}
          disabled={clearingData}
          onPress={() => {
            setAppInfoVisible(false);
            setDemoConfirmVisible(true);
          }}
        />
        <SheetDivider insetLeft={38} />
        <SheetActionRow
          icon="delete-sweep-outline"
          title="Clear All Data"
          subtitle="Erase all items, sales & stock history"
          destructive
          loading={clearingData}
          disabled={loadingSample}
          onPress={() => {
            setAppInfoVisible(false);
            setClearConfirmVisible(true);
          }}
        />
      </BottomSheet>

      {/* Demo Data Confirmation Sheet */}
      <ConfirmSheet
        visible={demoConfirmVisible}
        title="Load Demo Data?"
        message="Adds 15 sample store items and 21 days of demo sales to explore POS and Restock."
        confirmLabel="Load Demo Data"
        loading={loadingSample}
        onCancel={() => setDemoConfirmVisible(false)}
        onConfirm={() => {
          handleLoadSampleSales().catch(() => {});
        }}
      />

      {/* Clear All Data Confirmation Sheet */}
      <ConfirmSheet
        visible={clearConfirmVisible}
        title="Clear All Data?"
        message="Permanently deletes all items, sales, stock history, and restock tips. Your theme and app lock settings stay safe."
        confirmLabel="Clear All Data"
        destructive
        loading={clearingData}
        onCancel={() => setClearConfirmVisible(false)}
        onConfirm={() => {
          handleClearAllData().catch(() => {});
        }}
      />
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.background,
    },
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: FLOATING_TAB_CLEARANCE,
      gap: 18,
    },
    section: {
      gap: 6,
    },
    sectionHeader: {
      paddingHorizontal: 14,
      fontSize: 11,
      fontFamily: FONTS.semiBold,
      letterSpacing: 0.8,
      color: theme.textMuted,
    },
    group: {
      backgroundColor: theme.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border,
      overflow: 'hidden',
    },
    themeRow: {
      minHeight: 58,
      paddingHorizontal: 14,
      paddingVertical: 9,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    themeRowLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    themeToggleWrap: {
      width: 176,
    },
    row: {
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    rowPressed: {
      backgroundColor: theme.surfaceElevated,
    },
    iconSlot: {
      width: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowTextBlock: {
      flex: 1,
      justifyContent: 'center',
      gap: 2,
    },
    rowTitle: {
      fontSize: 15,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
    accentRowTitle: {
      fontSize: 15,
      fontFamily: FONTS.semiBold,
      color: theme.accentBright,
    },
    rowSubtitle: {
      fontSize: 12,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
    },
    rightAccessory: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    rightValue: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.border,
      marginLeft: 52,
    },
    inlineStatusBar: {
      paddingLeft: 52,
      paddingRight: 16,
      paddingBottom: 12,
      paddingTop: 0,
    },
    inlineStatusText: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      lineHeight: 18,
    },
    statusAccent: {
      color: theme.accentBright,
    },
    statusOk: {
      color: theme.okText,
    },
    statusMuted: {
      color: theme.textSecondary,
    },
    sheetStatusLine: {
      fontSize: 13,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      paddingBottom: 12,
    },
    sheetErrorText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.dangerText,
      paddingTop: 8,
    },
    legalFooterBtn: {
      paddingVertical: 6,
      paddingHorizontal: 12,
      alignItems: 'center',
    },
    legalFooterPressed: {
      opacity: 0.7,
    },
    legalFooterText: {
      fontSize: 11.5,
      fontFamily: FONTS.regular,
      color: theme.textMuted,
      textAlign: 'center',
      lineHeight: 17,
    },
    legalFooterLink: {
      fontFamily: FONTS.semiBold,
      color: theme.sheetAccent,
    },
  });
}
