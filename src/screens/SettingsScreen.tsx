import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PinSetupModal } from '../components';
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
import type { UpdateCheckResult } from '../types/models';

export interface SettingsScreenProps {
  refreshSignal: number;
  onDataMutated: () => void;
  onLockConfigChanged: () => void;
  onLockNow: () => void;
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

export function SettingsScreen({
  refreshSignal,
  onDataMutated,
  onLockConfigChanged,
  onLockNow,
}: SettingsScreenProps) {
  const db = useSQLiteContext();
  const [liteRtReady, setLiteRtReady] = useState(false);
  const [workerStatus, setWorkerStatus] =
    useState<BackgroundForecastStatus | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [driftCount, setDriftCount] = useState(0);
  const [lastUpdateCheck, setLastUpdateCheck] =
    useState<UpdateCheckResult | null>(null);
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
    } catch (err) {
      Alert.alert(
        'Update Check Failed',
        err instanceof Error ? err.message : 'Unable to check for updates.'
      );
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
        'Background Forecast Refreshed',
        enqueued
          ? 'WorkManager job queued and local demand_forecasts cache updated.'
          : 'Local demand_forecasts cache updated offline.'
      );
    } catch (err) {
      Alert.alert(
        'Forecast Error',
        err instanceof Error ? err.message : 'Failed to run forecast job.'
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

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Owner Security (PIN / Biometrics)</Text>
        <Text style={styles.bodyText}>
          Optionally lock Restock Analytics, Sales Ledger, and Settings with a
          salted local PIN hash and device biometrics while keeping POS checkout
          fast.
        </Text>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Owner Lock</Text>
          <Text
            style={
              lockStatus.enabled ? styles.infoValueOk : styles.infoValueMuted
            }
          >
            {lockStatus.enabled
              ? `Enabled (${lockStatus.pinLength}-digit PIN)`
              : 'Disabled (Optional)'}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Device Biometrics</Text>
          <Text style={styles.infoValue}>
            {biometrics.available
              ? lockStatus.biometricEnabled
                ? `${biometrics.label} Enabled`
                : `${biometrics.label} Available`
              : 'Not Enrolled'}
          </Text>
        </View>

        <View style={styles.btnStack}>
          {!lockStatus.enabled ? (
            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.pressed,
              ]}
              onPress={() => setPinModalMode('enable')}
            >
              <Text style={styles.primaryBtnText}>
                Enable Owner PIN / Biometric Lock
              </Text>
            </Pressable>
          ) : (
            <>
              {biometrics.available ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => {
                    handleToggleBiometrics().catch(() => {});
                  }}
                >
                  <Text style={styles.secondaryBtnText}>
                    {lockStatus.biometricEnabled
                      ? `Disable ${biometrics.label} Unlock`
                      : `Enable ${biometrics.label} Unlock`}
                  </Text>
                </Pressable>
              ) : null}

              <View style={styles.inlineRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.halfSecondaryBtn,
                    pressed && styles.pressed,
                  ]}
                  onPress={onLockNow}
                >
                  <Text style={styles.secondaryBtnText}>Lock Now</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.halfDangerBtn,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setPinModalMode('disable')}
                >
                  <Text style={styles.dangerBtnText}>Disable Lock</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Export / Backup Database (Local)</Text>
        <Text style={styles.bodyText}>
          Save a complete offline copy of your store data directly to Android{' '}
          <Text style={styles.bold}>Downloads/TindaApp/</Text> so you never lose
          records when switching phones.
        </Text>

        {lastBackup ? (
          <View style={styles.backupBox}>
            <Text style={styles.backupTitle}>
              Last Backup ({lastBackup.format === 'SQLITE_DB' ? 'SQLite .db' : 'CSV'})
            </Text>
            <Text style={styles.backupMeta}>{lastBackup.locationLabel}</Text>
            <Text style={styles.backupMeta}>
              {formatBytes(lastBackup.bytesWritten)} •{' '}
              {formatTimestamp(lastBackup.exportedAt)}
            </Text>
          </View>
        ) : null}

        <View style={styles.btnStack}>
          <Pressable
            style={({ pressed }) => [
              styles.exportDbBtn,
              exportingType !== null && styles.disabledBtn,
              pressed && exportingType === null && styles.pressed,
            ]}
            disabled={exportingType !== null}
            onPress={() => {
              handleExportSqliteBackup().catch(() => {});
            }}
          >
            {exportingType === 'db' ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                Export SQLite Backup (.db) to Downloads
              </Text>
            )}
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryBtn,
              exportingType !== null && styles.disabledBtn,
              pressed && exportingType === null && styles.pressed,
            ]}
            disabled={exportingType !== null}
            onPress={() => {
              handleExportCsvBackup().catch(() => {});
            }}
          >
            {exportingType === 'csv' ? (
              <ActivityIndicator size="small" color="#0F172A" />
            ) : (
              <Text style={styles.secondaryBtnText}>
                Export Spreadsheet Backup (.csv) to Downloads
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Offline-First & Data Integrity</Text>
        <Text style={styles.bodyText}>
          All SQLite queries are strictly parameterized, stock changes use
          commutative deltas, and zero store data is ever transmitted to any
          external server.
        </Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Ledger Integrity</Text>
          <Text style={styles.infoValueOk}>
            {driftCount === 0 ? '0 Drift (Verified)' : `${driftCount} Drift`}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Pending Sync Outbox</Text>
          <Text style={styles.infoValue}>{outboxCount} local mutations</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>On-Device AI & WorkManager</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>LiteRT Runtime (Android)</Text>
          <Text
            style={liteRtReady ? styles.infoValueOk : styles.infoValueMuted}
          >
            {liteRtReady ? 'Active (Interpreter CPU)' : 'WMA Fallback Active'}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Periodic Worker (6h)</Text>
          <Text style={styles.infoValue}>
            {workerStatus?.periodicState ?? 'Local Mode'}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Last Background Run</Text>
          <Text style={styles.infoValue}>
            {formatTimestamp(workerStatus?.lastCompletedAt)}
          </Text>
        </View>

        <View style={styles.btnStack}>
          <Pressable
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && styles.pressed,
            ]}
            disabled={runningWorker}
            onPress={() => {
              handleRunBackgroundForecast().catch(() => {});
            }}
          >
            {runningWorker ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                Recalculate Forecasts in Background
              </Text>
            )}
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
            disabled={seedingDemo}
            onPress={() => {
              handleLoadDemoHistory().catch(() => {});
            }}
          >
            <Text style={styles.secondaryBtnText}>
              {seedingDemo
                ? 'Generating 21-Day Demo Sales…'
                : 'Load 21-Day Demo Sales History (Offline)'}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>App Updates (Manual Only)</Text>
        <Text style={styles.bodyText}>
          TindaApp never connects to the internet automatically. Tap below only
          when you have Wi-Fi or mobile data and want to check for a newer APK
          version.
        </Text>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Installed Version</Text>
          <Text style={styles.infoValue}>v{APP_VERSION}</Text>
        </View>

        {lastUpdateCheck ? (
          <View style={styles.updateStatusBox}>
            <Text style={styles.updateStatusTitle}>
              {lastUpdateCheck.status === 'UPDATE_AVAILABLE'
                ? `Update Available (v${lastUpdateCheck.latestVersion})`
                : lastUpdateCheck.status === 'UP_TO_DATE'
                  ? 'Up to Date'
                  : 'Offline / Unreachable'}
            </Text>
            <Text style={styles.updateStatusMsg}>
              {lastUpdateCheck.message}
            </Text>
            <Text style={styles.updateCheckedAt}>
              Last checked: {formatTimestamp(lastUpdateCheck.checkedAt)}
            </Text>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.updateBtn,
            checkingUpdates && styles.disabledBtn,
            pressed && !checkingUpdates && styles.pressed,
          ]}
          disabled={checkingUpdates}
          onPress={() => {
            handleManualUpdateCheck().catch(() => {});
          }}
          accessibilityRole="button"
        >
          {checkingUpdates ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.updateBtnText}>Check for App Updates</Text>
          )}
        </Pressable>
      </View>

      <PinSetupModal
        visible={pinModalMode !== null}
        mode={pinModalMode ?? 'enable'}
        biometricAvailable={biometrics.available}
        biometricLabel={biometrics.label}
        onClose={() => setPinModalMode(null)}
        onEnablePin={handleEnablePin}
        onDisablePin={handleDisablePin}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F6F8',
  },
  content: {
    padding: 12,
    gap: 12,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  bodyText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },
  bold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'right',
    flexShrink: 1,
  },
  infoValueOk: {
    fontSize: 13,
    fontWeight: '800',
    color: '#047857',
  },
  infoValueMuted: {
    fontSize: 13,
    fontWeight: '800',
    color: '#B45309',
  },
  btnStack: {
    gap: 8,
    marginTop: 4,
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
  },
  halfSecondaryBtn: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halfDangerBtn: {
    flex: 1,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '800',
  },
  primaryBtn: {
    backgroundColor: '#0F766E',
    minHeight: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  exportDbBtn: {
    backgroundColor: '#059669',
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    color: '#1E293B',
    fontSize: 13,
    fontWeight: '800',
  },
  backupBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  backupTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: '#065F46',
  },
  backupMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: '#047857',
  },
  updateStatusBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  updateStatusTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  updateStatusMsg: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 17,
  },
  updateCheckedAt: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  updateBtn: {
    backgroundColor: '#0F172A',
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  updateBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.85,
  },
});
