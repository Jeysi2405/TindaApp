import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { PinSetupModal, PulsingRadarIcon, UpdateModal } from '../components';
import {
  APP_VERSION,
  checkForAppUpdatesManual,
  disableOwnerPinLock,
  enableOwnerPinLock,
  generateStoreCsvSnapshot,
  getLastBackupMetadata,
  getLastUpdateCheckResult,
  getOwnerLockStatus,
  getPendingOutboxCount,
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
  isLiteRTAvailableAsync,
  scheduleBackgroundForecastAsync,
  triggerImmediateBackgroundForecastAsync,
  type BackgroundForecastStatus,
} from '../services/nativeLiteRtBridge';
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
import type { UpdateCheckResult } from '../types/models';

export interface SettingsScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
  onLockConfigChanged: () => void;
  onLockNow?: () => void;
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatFriendlyUpdateStatus(result: UpdateCheckResult): string {
  if (result.status === 'OFFLINE_OR_UNREACHABLE') {
    return /HTTP\s+\d+/i.test(result.message)
      ? "Couldn't reach update server. Your data remains offline."
      : result.message;
  }
  return result.message;
}

export function SettingsScreen({
  refreshSignal,
  onDataMutated,
  onLockConfigChanged,
}: SettingsScreenProps) {
  const db = useSQLiteContext();
  const [liteRtReady, setLiteRtReady] = useState(false);
  const [workerStatus, setWorkerStatus] =
    useState<BackgroundForecastStatus | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [driftCount, setDriftCount] = useState(0);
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
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [runningWorker, setRunningWorker] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [exportingType, setExportingType] = useState<'db' | 'csv' | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      isLiteRTAvailableAsync(),
      getBackgroundForecastStatusAsync(),
      getPendingOutboxCount(db),
      verifyStockIntegrity(db),
      getLastUpdateCheckResult(db),
      getOwnerLockStatus(db),
      getBiometricCapabilityAsync(),
      getLastBackupMetadata(db),
    ])
      .then(
        ([
          ready,
          status,
          pendingOutbox,
          integrity,
          savedUpdateCheck,
          ownerLock,
          bioCap,
          backupMeta,
        ]) => {
          if (!cancelled) {
            setLiteRtReady(ready);
            setWorkerStatus(status);
            setOutboxCount(pendingOutbox);
            setDriftCount(integrity.filter((r) => r.drift !== 0).length);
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
      Alert.alert(
        'Owner Lock Enabled',
        'Restock Analytics, Sales Ledger, and Settings are now protected with your local Owner PIN.'
      );
    },
    [db, onLockConfigChanged]
  );

  const handleDisablePin = useCallback(
    async (currentPin: string) => {
      const updated = await disableOwnerPinLock(db, currentPin);
      setLockStatus(updated);
      onLockConfigChanged();
      Alert.alert(
        'Owner Lock Disabled',
        'Analytics and Settings are now unlocked.'
      );
    },
    [db, onLockConfigChanged]
  );

  const handleToggleBiometrics = useCallback(async () => {
    try {
      const updated = await setBiometricUnlockEnabled(
        db,
        !lockStatus.biometricEnabled
      );
      setLockStatus(updated);
      onLockConfigChanged();
    } catch (err) {
      Alert.alert(
        'Biometric Setting',
        err instanceof Error ? err.message : 'Unable to update setting.'
      );
    }
  }, [db, lockStatus.biometricEnabled, onLockConfigChanged]);

  const handleExportSqliteBackup = useCallback(async () => {
    setExportingType('db');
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
      Alert.alert(
        'SQLite Backup Saved',
        `Saved full offline database backup (${formatBytes(exported.bytesWritten)}) to:\n${exported.locationLabel}`
      );
    } catch (err) {
      Alert.alert(
        'Backup Failed',
        err instanceof Error ? err.message : 'Unable to export SQLite backup.'
      );
    } finally {
      setExportingType(null);
    }
  }, [db]);

  const handleExportCsvBackup = useCallback(async () => {
    setExportingType('csv');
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
      Alert.alert(
        'CSV Export Saved',
        `Exported ${bundle.productCount} products, ${bundle.saleCount} sales, and ${bundle.movementCount} stock deltas (${formatBytes(exported.bytesWritten)}) to:\n${exported.locationLabel}`
      );
    } catch (err) {
      Alert.alert(
        'CSV Export Failed',
        err instanceof Error ? err.message : 'Unable to export CSV.'
      );
    } finally {
      setExportingType(null);
    }
  }, [db]);

  const handleManualUpdateCheck = useCallback(async () => {
    setCheckingUpdates(true);
    try {
      const result = await checkForAppUpdatesManual(db, {
        currentVersion: APP_VERSION,
      });
      setLastUpdateCheck(result);
      setShowUpdateStatus(true);
      if (result.status === 'UPDATE_AVAILABLE') {
        setUpdateModalVisible(true);
      }
    } catch {
      setLastUpdateCheck({
        status: 'OFFLINE_OR_UNREACHABLE',
        currentVersion: APP_VERSION,
        latestVersion: null,
        updateAvailable: false,
        checkedAt: new Date().toISOString(),
        message: "Couldn't reach update server. Your data remains offline.",
      });
      setShowUpdateStatus(true);
    } finally {
      setCheckingUpdates(false);
    }
  }, [db]);

  const handleRunBackgroundForecast = useCallback(async () => {
    setRunningWorker(true);
    try {
      await scheduleBackgroundForecastAsync(6);
      const enqueued = await triggerImmediateBackgroundForecastAsync();
      await refreshDemandForecasts(db, { backend: androidLiteRtBackend });
      const status = await getBackgroundForecastStatusAsync();
      setWorkerStatus(status);
      onDataMutated();
      Alert.alert(
        'AI Forecasts Refreshed',
        enqueued
          ? 'WorkManager job queued and local forecasts updated.'
          : 'Local demand forecasts updated offline.'
      );
    } catch (err) {
      Alert.alert(
        'Forecast Error',
        err instanceof Error ? err.message : 'Failed to refresh forecasts.'
      );
    } finally {
      setRunningWorker(false);
    }
  }, [db, onDataMutated]);

  const handleLoadDemoHistory = useCallback(async () => {
    setSeedingDemo(true);
    try {
      const seeded = await seedDemoSalesHistory(db);
      const fresh = await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      onDataMutated();
      Alert.alert(
        'Demo Sales History',
        seeded.salesCreated > 0
          ? `Added 21 days of local sales (${seeded.unitsSold} pcs). Forecasts: ${fresh.litertCount} LiteRT, ${fresh.wmaFallbackCount} WMA.`
          : '21-day demo sales history is already present in SQLite.'
      );
    } catch (err) {
      Alert.alert(
        'Demo Seed Failed',
        err instanceof Error ? err.message : 'Unable to generate demo data.'
      );
    } finally {
      setSeedingDemo(false);
    }
  }, [db, onDataMutated]);

  const confirmLoadDemoHistory = useCallback(() => {
    Alert.alert(
      'Load 21-Day Demo Sales History?',
      'This adds 21 days of sample sales to your local SQLite database and recalculates forecasts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Load Demo Data',
          onPress: () => {
            handleLoadDemoHistory().catch(() => {});
          },
        },
      ]
    );
  }, [handleLoadDemoHistory]);

  const showBiometricRow = lockStatus.enabled && biometrics.available;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {/* SECURITY */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>SECURITY</Text>
        <View style={styles.sectionGroup}>
          <View style={styles.row}>
            <Pressable
              style={({ pressed }) => [
                styles.rowTextBlock,
                styles.rowTextTapArea,
                pressed && styles.rowTextPressed,
              ]}
              onPress={() =>
                setPinModalMode(lockStatus.enabled ? 'disable' : 'enable')
              }
              accessibilityRole="switch"
              accessibilityState={{ checked: lockStatus.enabled }}
              accessibilityLabel="Owner Lock"
            >
              <Text style={styles.rowTitle}>Owner Lock</Text>
            </Pressable>
            <Switch
              value={lockStatus.enabled}
              onValueChange={() =>
                setPinModalMode(lockStatus.enabled ? 'disable' : 'enable')
              }
              trackColor={{
                false: DARK_THEME.borderStrong,
                true: DARK_THEME.accentDeep,
              }}
              thumbColor={
                lockStatus.enabled
                  ? DARK_THEME.accentBright
                  : DARK_THEME.textSecondary
              }
              ios_backgroundColor={DARK_THEME.borderStrong}
              accessibilityLabel="Owner Lock"
            />
          </View>

          {showBiometricRow ? (
            <>
              <View style={styles.divider} />
              <View style={styles.row}>
                <Pressable
                  style={({ pressed }) => [
                    styles.rowTextBlock,
                    styles.rowTextTapArea,
                    pressed && styles.rowTextPressed,
                  ]}
                  onPress={() => {
                    handleToggleBiometrics().catch(() => {});
                  }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: lockStatus.biometricEnabled }}
                  accessibilityLabel="Biometric Unlock"
                >
                  <Text style={styles.rowTitle}>Biometric Unlock</Text>
                </Pressable>
                <Switch
                  value={lockStatus.biometricEnabled}
                  onValueChange={() => {
                    handleToggleBiometrics().catch(() => {});
                  }}
                  trackColor={{
                    false: DARK_THEME.borderStrong,
                    true: DARK_THEME.accentDeep,
                  }}
                  thumbColor={
                    lockStatus.biometricEnabled
                      ? DARK_THEME.accentBright
                      : DARK_THEME.textSecondary
                  }
                  ios_backgroundColor={DARK_THEME.borderStrong}
                  accessibilityLabel="Biometric Unlock"
                />
              </View>
            </>
          ) : null}
        </View>
      </View>

      {/* STORE DATA */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>STORE DATA</Text>
        <View style={styles.sectionGroup}>
          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => setBackupSheetVisible(true)}
            accessibilityRole="button"
          >
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>Backup Data</Text>
              <Text style={styles.rowSubtitle}>Downloads/TindaApp</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            style={({ pressed }) => [
              styles.row,
              pressed && !runningWorker && styles.rowPressed,
            ]}
            disabled={runningWorker}
            onPress={() => {
              handleRunBackgroundForecast().catch(() => {});
            }}
            accessibilityRole="button"
          >
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>Refresh AI Forecasts</Text>
              <Text style={styles.rowSubtitle} numberOfLines={1}>
                Last run: {formatTimestamp(workerStatus?.lastCompletedAt)}
              </Text>
            </View>
            {runningWorker ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : null}
          </Pressable>
        </View>
      </View>

      {/* APP */}
      <View style={styles.section}>
        <Text style={styles.sectionHeader}>APP</Text>
        <View style={styles.sectionGroup}>
          <Pressable
            style={({ pressed }) => [
              styles.row,
              pressed && !checkingUpdates && styles.rowPressed,
            ]}
            disabled={checkingUpdates}
            onPress={() => {
              handleManualUpdateCheck().catch(() => {});
            }}
            accessibilityRole="button"
          >
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>Check for Updates</Text>
            </View>
            {checkingUpdates ? (
              <PulsingRadarIcon size={22} />
            ) : (
              <Text style={styles.rightValue}>v{APP_VERSION}</Text>
            )}
          </Pressable>

          {showUpdateStatus && lastUpdateCheck ? (
            <Pressable
              style={styles.inlineStatusBar}
              disabled={lastUpdateCheck.status !== 'UPDATE_AVAILABLE'}
              onPress={() => setUpdateModalVisible(true)}
            >
              <Text
                style={[
                  styles.inlineStatusText,
                  lastUpdateCheck.status === 'UPDATE_AVAILABLE'
                    ? styles.statusTeal
                    : lastUpdateCheck.status === 'UP_TO_DATE'
                      ? styles.statusOk
                      : styles.statusMuted,
                ]}
              >
                {formatFriendlyUpdateStatus(lastUpdateCheck)}
                {lastUpdateCheck.status === 'UPDATE_AVAILABLE'
                  ? ' Tap to update ›'
                  : ''}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.divider} />

          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => setDiagnosticsVisible(true)}
            accessibilityRole="button"
          >
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>System & Diagnostics</Text>
              <Text style={styles.rowSubtitle}>
                Offline · {driftCount} Drift
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        </View>
      </View>

      {/* PIN Setup / Disable Modal */}
      <PinSetupModal
        visible={pinModalMode !== null}
        mode={pinModalMode ?? 'enable'}
        biometricAvailable={biometrics.available}
        biometricLabel={biometrics.label}
        onClose={() => setPinModalMode(null)}
        onEnablePin={handleEnablePin}
        onDisablePin={handleDisablePin}
      />

      {/* Animated Release Update Sheet */}
      <UpdateModal
        visible={updateModalVisible}
        updateInfo={lastUpdateCheck}
        onClose={() => setUpdateModalVisible(false)}
      />

      {/* Backup Data Bottom Sheet */}
      <Modal
        visible={backupSheetVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (exportingType === null) setBackupSheetVisible(false);
        }}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={styles.sheetScrim}
            onPress={() => {
              if (exportingType === null) setBackupSheetVisible(false);
            }}
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>Backup Data</Text>
                <Text style={styles.sheetSubtitle}>
                  Saves to Downloads/TindaApp
                </Text>
              </View>
              <Pressable
                onPress={() => setBackupSheetVisible(false)}
                disabled={exportingType !== null}
                style={styles.closeBtn}
              >
                <Text style={styles.closeText}>Close</Text>
              </Pressable>
            </View>

            {lastBackup ? (
              <View style={styles.lastBackupRow}>
                <Text style={styles.lastBackupText}>
                  Last backup:{' '}
                  {lastBackup.format === 'SQLITE_DB' ? '.db' : '.csv'} ·{' '}
                  {formatBytes(lastBackup.bytesWritten)} ·{' '}
                  {formatTimestamp(lastBackup.exportedAt)}
                </Text>
              </View>
            ) : null}

            <View style={styles.sheetGroup}>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && exportingType === null && styles.rowPressed,
                ]}
                disabled={exportingType !== null}
                onPress={() => {
                  handleExportSqliteBackup().catch(() => {});
                }}
              >
                <View style={styles.rowTextBlock}>
                  <Text style={styles.sheetRowTitle}>
                    Export SQLite Database (.db)
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    Complete offline database file
                  </Text>
                </View>
                {exportingType === 'db' ? (
                  <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
                ) : (
                  <Text style={styles.chevron}>›</Text>
                )}
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                style={({ pressed }) => [
                  styles.sheetRow,
                  pressed && exportingType === null && styles.rowPressed,
                ]}
                disabled={exportingType !== null}
                onPress={() => {
                  handleExportCsvBackup().catch(() => {});
                }}
              >
                <View style={styles.rowTextBlock}>
                  <Text style={styles.sheetRowTitle}>
                    Export Spreadsheet (.csv)
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    Products, sales, and stock movements
                  </Text>
                </View>
                {exportingType === 'csv' ? (
                  <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
                ) : (
                  <Text style={styles.chevron}>›</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* System & Diagnostics Bottom Sheet */}
      <Modal
        visible={diagnosticsVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setDiagnosticsVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={styles.sheetScrim}
            onPress={() => setDiagnosticsVisible(false)}
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View>
                <Text style={styles.sheetTitle}>System & Diagnostics</Text>
                <Text style={styles.sheetSubtitle}>
                  Local database & on-device AI
                </Text>
              </View>
              <Pressable
                onPress={() => setDiagnosticsVisible(false)}
                style={styles.closeBtn}
              >
                <Text style={styles.closeText}>Close</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.diagScroll} bounces={false}>
              <View style={styles.sheetGroup}>
                <View style={styles.diagRow}>
                  <Text style={styles.diagLabel}>Ledger Integrity</Text>
                  <Text
                    style={
                      driftCount === 0
                        ? styles.diagValueOk
                        : styles.diagValueWarn
                    }
                  >
                    {driftCount === 0
                      ? '0 Drift (Verified)'
                      : `${driftCount} Drift`}
                  </Text>
                </View>
                <View style={styles.divider} />

                <View style={styles.diagRow}>
                  <Text style={styles.diagLabel}>Pending Sync Outbox</Text>
                  <Text style={styles.diagValue}>{outboxCount}</Text>
                </View>
                <View style={styles.divider} />

                <View style={styles.diagRow}>
                  <Text style={styles.diagLabel}>LiteRT Runtime</Text>
                  <Text
                    style={
                      liteRtReady ? styles.diagValueOk : styles.diagValueMuted
                    }
                  >
                    {liteRtReady ? 'Active (CPU)' : 'WMA Fallback'}
                  </Text>
                </View>
                <View style={styles.divider} />

                <View style={styles.diagRow}>
                  <Text style={styles.diagLabel}>WorkManager (6h)</Text>
                  <Text style={styles.diagValue}>
                    {workerStatus?.periodicState ?? 'Local Mode'}
                  </Text>
                </View>
                <View style={styles.divider} />

                <View style={styles.diagRow}>
                  <Text style={styles.diagLabel}>Last Forecast Run</Text>
                  <Text style={styles.diagValue} numberOfLines={1}>
                    {formatTimestamp(workerStatus?.lastCompletedAt)}
                  </Text>
                </View>
                <View style={styles.divider} />

                <Pressable
                  style={({ pressed }) => [
                    styles.sheetRow,
                    pressed && !seedingDemo && styles.rowPressed,
                  ]}
                  disabled={seedingDemo}
                  onPress={confirmLoadDemoHistory}
                  accessibilityRole="button"
                >
                  <Text style={styles.tealActionText}>
                    {seedingDemo
                      ? 'Loading 21-Day Demo Sales…'
                      : 'Load 21-Day Demo Sales History'}
                  </Text>
                  {seedingDemo ? (
                    <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
                  ) : null}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  content: {
    paddingTop: 20,
    paddingBottom: FLOATING_TAB_CLEARANCE + 12,
    gap: 24,
  },
  section: {
    gap: 8,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: DARK_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  sectionGroup: {
    backgroundColor: DARK_THEME.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: DARK_THEME.border,
  },
  row: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowPressed: {
    backgroundColor: DARK_THEME.surfaceElevated,
  },
  rowTextBlock: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
  },
  rowTextTapArea: {
    minHeight: 36,
  },
  rowTextPressed: {
    opacity: 0.7,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: DARK_THEME.textPrimary,
  },
  rowSubtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
  },
  rightValue: {
    fontSize: 14,
    fontWeight: '600',
    color: DARK_THEME.textSecondary,
  },
  chevron: {
    fontSize: 22,
    lineHeight: 24,
    color: DARK_THEME.textMuted,
    fontWeight: '400',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: DARK_THEME.border,
    marginLeft: 16,
  },
  inlineStatusBar: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 2,
  },
  inlineStatusText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  statusTeal: {
    color: DARK_THEME.accentBright,
  },
  statusOk: {
    color: DARK_THEME.okText,
  },
  statusMuted: {
    color: DARK_THEME.textSecondary,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: DARK_THEME.backdrop,
    justifyContent: 'flex-end',
  },
  sheetScrim: {
    flex: 1,
  },
  sheet: {
    backgroundColor: DARK_THEME.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    paddingBottom: 28,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: DARK_THEME.handle,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DARK_THEME.border,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  sheetSubtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
  },
  lastBackupRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DARK_THEME.accentBorder,
  },
  lastBackupText: {
    fontSize: 12,
    fontWeight: '600',
    color: DARK_THEME.accentBright,
  },
  sheetGroup: {
    backgroundColor: DARK_THEME.surface,
  },
  diagScroll: {
    maxHeight: 420,
  },
  sheetRow: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetRowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: DARK_THEME.textPrimary,
  },
  diagRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  diagLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: DARK_THEME.textSecondary,
  },
  diagValue: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  diagValueOk: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_THEME.okText,
  },
  diagValueWarn: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_THEME.warnText,
  },
  diagValueMuted: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  tealActionText: {
    fontSize: 15,
    fontWeight: '700',
    color: DARK_THEME.accentBright,
  },
});
