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
  PinSetupModal,
  PulsingRadarIcon,
  SheetActionRow,
  SheetDivider,
  SheetInfoRow,
  UpdateModal,
} from '../components';
import {
  APP_VERSION,
  checkForAppUpdatesManual,
  disableOwnerPinLock,
  enableOwnerPinLock,
  generateStoreCsvSnapshot,
  getLastBackupMetadata,
  getLastUpdateCheckResult,
  getOwnerLockStatus,
  recordLastBackupMetadata,
  refreshDemandForecasts,
  seedDemoSalesHistory,
  setBiometricUnlockEnabled,
  verifyStockIntegrity,
  type LocalBackupMetadata,
  type OwnerLockStatus,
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

interface ToastMessage {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}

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
    return /HTTP\s+\d+/i.test(result.message)
      ? 'No internet right now. Try again later.'
      : result.message;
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
  const [pinModalMode, setPinModalMode] = useState<'enable' | 'disable' | null>(
    null
  );
  const [backupSheetVisible, setBackupSheetVisible] = useState(false);
  const [diagnosticsVisible, setDiagnosticsVisible] = useState(false);
  const [demoConfirmVisible, setDemoConfirmVisible] = useState(false);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [refreshingTips, setRefreshingTips] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [exportingType, setExportingType] = useState<'db' | 'csv' | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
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
      }, 3600);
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
    ])
      .then(
        ([
          status,
          integrity,
          savedUpdateCheck,
          ownerLock,
          bioCap,
          backupMeta,
        ]) => {
          if (!cancelled) {
            setWorkerStatus(status);
            setIssueCount(integrity.filter((r) => r.drift !== 0).length);
            setLastUpdateCheck(savedUpdateCheck);
            setLockStatus(ownerLock);
            setBiometrics(bioCap);
            setLastBackup(backupMeta);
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
      showToast('Owner PIN enabled');
    },
    [db, onLockConfigChanged, showToast]
  );

  const handleDisablePin = useCallback(
    async (currentPin: string) => {
      const updated = await disableOwnerPinLock(db, currentPin);
      setLockStatus(updated);
      onLockConfigChanged();
      hapticSuccess();
      showToast('Owner PIN turned off');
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
        err instanceof Error ? err.message : 'Could not update setting.',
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
      showToast(
        `Backup saved (${formatBytes(exported.bytesWritten)}) · ${exported.locationLabel}`
      );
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
      showToast(
        `CSV saved (${bundle.productCount} items, ${bundle.saleCount} sales)`
      );
    } catch (err) {
      hapticError();
      setBackupError(
        err instanceof Error ? err.message : 'Could not export CSV.'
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
        message: 'No internet right now. Try again later.',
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
      showToast('Restock forecast updated');
    } catch (err) {
      hapticError();
      showToast(
        err instanceof Error ? err.message : 'Could not update forecast.',
        'error'
      );
    } finally {
      setRefreshingTips(false);
    }
  }, [db, onDataMutated, showToast]);

  const handleLoadSampleSales = useCallback(async () => {
    setLoadingSample(true);
    try {
      const seeded = await seedDemoSalesHistory(db);
      await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      onDataMutated();
      setDemoConfirmVisible(false);
      setDiagnosticsVisible(false);
      hapticSuccess();
      showToast(
        seeded.salesCreated > 0
          ? `Added 21 days of demo sales (${seeded.unitsSold} items)`
          : 'Demo sales already loaded'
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

  const showBiometricRow = lockStatus.enabled && biometrics.available;

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* APPEARANCE */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>APPEARANCE</Text>
          <View style={styles.group}>
            <View style={styles.themeRow}>
              <View style={styles.themeRowTop}>
                <BareRowIcon
                  name={mode === 'dark' ? 'weather-night' : 'weather-sunny'}
                  color={mode === 'dark' ? theme.brandAmber : theme.accent}
                  styles={styles}
                />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.rowTitle}>Theme</Text>
                  <Text style={styles.rowSubtitle}>
                    {mode === 'dark' ? 'Pitch Black Dark' : 'Light Mode'}
                  </Text>
                </View>
              </View>

              <View style={styles.themeSegmentTrack}>
                <Pressable
                  style={[
                    styles.themeSegmentBtn,
                    mode === 'dark' && styles.themeSegmentBtnActive,
                  ]}
                  onPress={() => {
                    if (mode !== 'dark') {
                      hapticSelect();
                      setThemeMode('dark');
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === 'dark' }}
                >
                  <MaterialCommunityIcons
                    name="weather-night"
                    size={15}
                    color={mode === 'dark' ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeSegmentText,
                      mode === 'dark' && styles.themeSegmentTextActive,
                    ]}
                  >
                    Pitch Black
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.themeSegmentBtn,
                    mode === 'light' && styles.themeSegmentBtnActive,
                  ]}
                  onPress={() => {
                    if (mode !== 'light') {
                      hapticSelect();
                      setThemeMode('light');
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === 'light' }}
                >
                  <MaterialCommunityIcons
                    name="weather-sunny"
                    size={15}
                    color={mode === 'light' ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeSegmentText,
                      mode === 'light' && styles.themeSegmentTextActive,
                    ]}
                  >
                    Light
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>

        {/* OWNER LOCK */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>OWNER LOCK</Text>
          <View style={styles.group}>
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                hapticSelect();
                setPinModalMode(lockStatus.enabled ? 'disable' : 'enable');
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: lockStatus.enabled }}
              accessibilityLabel="Owner PIN"
            >
              <BareRowIcon name="lock-outline" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>Owner PIN</Text>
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
                accessibilityLabel="Owner PIN"
              />
            </Pressable>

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

        {/* BACKUP */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>BACKUP</Text>
          <View style={styles.group}>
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
                <Text style={styles.rowTitle}>Backup Data</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {lastBackup
                    ? `Last saved ${formatShortDate(lastBackup.exportedAt)}`
                    : 'Downloads/TindaApp'}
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

        {/* UPDATES */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>UPDATES</Text>
          <View style={styles.group}>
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
                <Text style={styles.rowTitle}>Check for Updates</Text>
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
          </View>
        </View>

        {/* SYSTEM & DIAGNOSTICS */}
        <View style={styles.section}>
          <Text style={styles.sectionHeader}>SYSTEM & DIAGNOSTICS</Text>
          <View style={styles.group}>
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
                <Text style={styles.rowTitle}>Update Restock Tips</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {workerStatus?.lastCompletedAt
                    ? `Updated ${formatShortDate(workerStatus.lastCompletedAt)}`
                    : 'Not updated yet'}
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

            <View style={styles.divider} />

            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => {
                hapticSelect();
                setDiagnosticsVisible(true);
              }}
              accessibilityRole="button"
            >
              <BareRowIcon name="information-outline" styles={styles} />
              <View style={styles.rowTextBlock}>
                <Text style={styles.rowTitle}>System & Diagnostics</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {issueCount === 0
                    ? `All good · v${APP_VERSION}`
                    : `${issueCount} stock check alerts`}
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
      </ScrollView>

      {/* Non-blocking status toast */}
      {toast ? (
        <FadeSlideIn
          key={toast.id}
          offsetY={16}
          duration={180}
          style={styles.toastWrap}
        >
          <Pressable
            style={styles.toast}
            onPress={() => setToast(null)}
            accessibilityRole="alert"
          >
            <MaterialCommunityIcons
              name={
                toast.tone === 'error'
                  ? 'alert-circle-outline'
                  : 'check-circle-outline'
              }
              size={20}
              color={toast.tone === 'error' ? theme.dangerText : theme.okText}
            />
            <Text style={styles.toastText} numberOfLines={2}>
              {toast.text}
            </Text>
          </Pressable>
        </FadeSlideIn>
      ) : null}

      {/* Owner PIN Bottom Sheet */}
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

      {/* Backup Data Bottom Sheet */}
      <BottomSheet
        visible={backupSheetVisible}
        title="Backup Data"
        dismissible={exportingType === null}
        onClose={() => setBackupSheetVisible(false)}
      >
        <Text style={styles.sheetStatusLine}>
          {lastBackup
            ? `Last saved ${lastBackup.format === 'SQLITE_DB' ? '.db' : '.csv'} · ${formatBytes(lastBackup.bytesWritten)} · ${formatShortDate(lastBackup.exportedAt)}`
            : 'Exports save to Downloads/TindaApp'}
        </Text>

        <SheetDivider />

        <SheetActionRow
          icon="database-export-outline"
          title="Full Backup (.db)"
          subtitle="Complete store database"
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
          subtitle="Sales and stock tables"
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

      {/* System & Diagnostics Bottom Sheet */}
      <BottomSheet
        visible={diagnosticsVisible}
        title="System & Diagnostics"
        onClose={() => setDiagnosticsVisible(false)}
      >
        <SheetInfoRow label="Version" value={`v${APP_VERSION}`} />
        <SheetDivider />
        <SheetInfoRow label="Storage" value="On this phone" />
        <SheetDivider />
        <SheetInfoRow
          label="Stock Check"
          value={issueCount === 0 ? 'All Good' : `${issueCount} alerts`}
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
          title="Load Demo Sales"
          subtitle="21 days of sample history"
          loading={loadingSample}
          onPress={() => {
            setDiagnosticsVisible(false);
            setDemoConfirmVisible(true);
          }}
        />
      </BottomSheet>

      {/* Demo Data Confirmation Sheet */}
      <ConfirmSheet
        visible={demoConfirmVisible}
        title="Load Demo Sales?"
        message="Adds 21 days of sample sales so you can test restock forecasts."
        confirmLabel="Load Demo Sales"
        loading={loadingSample}
        onCancel={() => setDemoConfirmVisible(false)}
        onConfirm={() => {
          handleLoadSampleSales().catch(() => {});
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
      paddingBottom: FLOATING_TAB_CLEARANCE + 20,
      gap: 20,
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
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 10,
    },
    themeRowTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    themeSegmentTrack: {
      flexDirection: 'row',
      backgroundColor: theme.surfaceSubtle,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 3,
      gap: 4,
    },
    themeSegmentBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    themeSegmentBtnActive: {
      backgroundColor: theme.accentDeep,
    },
    themeSegmentText: {
      fontSize: 12.5,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    themeSegmentTextActive: {
      color: '#FFFFFF',
      fontFamily: FONTS.bold,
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
    toastWrap: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: FLOATING_TAB_CLEARANCE - 6,
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: theme.sheetSurface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.sheetBorder,
      paddingHorizontal: 14,
      paddingVertical: 12,
      elevation: 10,
      shadowColor: theme.shadow,
      shadowOpacity: theme.isDark ? 0.5 : 0.14,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    toastText: {
      flex: 1,
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textPrimary,
    },
  });
}
