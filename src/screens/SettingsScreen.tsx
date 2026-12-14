import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  FadeSlideIn,
  PinSetupModal,
  PulsingRadarIcon,
  ScalePressable,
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
import { DARK_THEME, FLOATING_TAB_CLEARANCE } from '../theme/colors';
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
  color = DARK_THEME.textSecondary,
}: {
  name: IconName;
  color?: string;
}) {
  return (
    <View style={styles.iconSlot}>
      <MaterialCommunityIcons name={name} size={22} color={color} />
    </View>
  );
}

function SpringSheet({
  visible,
  dismissible = true,
  onClose,
  children,
}: {
  visible: boolean;
  dismissible?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  const [slideY] = useState(() => new Animated.Value(90));

  useEffect(() => {
    if (!visible) return;
    backdropOpacity.setValue(0);
    slideY.setValue(90);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(slideY, {
        toValue: 0,
        damping: 22,
        stiffness: 260,
        mass: 0.85,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, slideY, visible]);

  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <Animated.View style={[styles.sheetBackdrop, { opacity: backdropOpacity }]}>
        <Pressable
          style={styles.sheetScrim}
          onPress={() => {
            if (dismissible) onClose();
          }}
        />
        <Animated.View
          style={[styles.sheet, { transform: [{ translateY: slideY }] }]}
        >
          <View style={styles.sheetHandle} />
          {children}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export function SettingsScreen({
  refreshSignal,
  onDataMutated,
  onLockConfigChanged,
  onLockNow,
}: SettingsScreenProps) {
  const db = useSQLiteContext();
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
  const [aboutVisible, setAboutVisible] = useState(false);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [refreshingTips, setRefreshingTips] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [exportingType, setExportingType] = useState<'db' | 'csv' | null>(null);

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
      Alert.alert(
        'PIN Turned On',
        'Restock, Sales, and Settings now need your PIN.'
      );
    },
    [db, onLockConfigChanged]
  );

  const handleDisablePin = useCallback(
    async (currentPin: string) => {
      const updated = await disableOwnerPinLock(db, currentPin);
      setLockStatus(updated);
      onLockConfigChanged();
      hapticSuccess();
      Alert.alert('PIN Turned Off', 'No PIN is needed anymore.');
    },
    [db, onLockConfigChanged]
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
      Alert.alert(
        'Could Not Change',
        err instanceof Error ? err.message : 'Try again.'
      );
    }
  }, [db, lockStatus.biometricEnabled, onLockConfigChanged]);

  const handleExportFullBackup = useCallback(async () => {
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
      hapticSuccess();
      Alert.alert(
        'Backup Saved',
        `Saved (${formatBytes(exported.bytesWritten)}) to ${exported.locationLabel}`
      );
    } catch (err) {
      hapticError();
      Alert.alert(
        'Backup Failed',
        err instanceof Error ? err.message : 'Could not save backup.'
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
      hapticSuccess();
      Alert.alert(
        'File Saved',
        `Saved ${bundle.productCount} items and ${bundle.saleCount} sales to ${exported.locationLabel}`
      );
    } catch (err) {
      hapticError();
      Alert.alert(
        'Save Failed',
        err instanceof Error ? err.message : 'Could not save file.'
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
      Alert.alert('Updated', 'Your restock list is up to date.');
    } catch (err) {
      hapticError();
      Alert.alert(
        'Could Not Update',
        err instanceof Error ? err.message : 'Try again.'
      );
    } finally {
      setRefreshingTips(false);
    }
  }, [db, onDataMutated]);

  const handleLoadSampleSales = useCallback(async () => {
    setLoadingSample(true);
    try {
      const seeded = await seedDemoSalesHistory(db);
      await refreshDemandForecasts(db, {
        backend: androidLiteRtBackend,
      });
      onDataMutated();
      hapticSuccess();
      Alert.alert(
        'Sample Sales',
        seeded.salesCreated > 0
          ? `Added 21 days of sample sales (${seeded.unitsSold} items).`
          : 'Sample sales are already added.'
      );
    } catch (err) {
      hapticError();
      Alert.alert(
        'Could Not Add',
        err instanceof Error ? err.message : 'Try again.'
      );
    } finally {
      setLoadingSample(false);
    }
  }, [db, onDataMutated]);

  const confirmLoadSampleSales = useCallback(() => {
    Alert.alert(
      'Add Sample Sales?',
      'This adds 21 days of sample sales so you can test the restock list.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add Sample',
          onPress: () => {
            handleLoadSampleSales().catch(() => {});
          },
        },
      ]
    );
  }, [handleLoadSampleSales]);

  const showBiometricRow = lockStatus.enabled && biometrics.available;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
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
            <BareRowIcon name="lock-outline" />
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
                false: DARK_THEME.border,
                true: DARK_THEME.accentDeep,
              }}
              thumbColor={
                lockStatus.enabled
                  ? DARK_THEME.accentBright
                  : DARK_THEME.textSecondary
              }
              ios_backgroundColor={DARK_THEME.border}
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
                <BareRowIcon name="fingerprint" />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.rowTitle}>{biometrics.label}</Text>
                </View>
                <Switch
                  value={lockStatus.biometricEnabled}
                  onValueChange={() => {
                    handleToggleBiometrics().catch(() => {});
                  }}
                  trackColor={{
                    false: DARK_THEME.border,
                    true: DARK_THEME.accentDeep,
                  }}
                  thumbColor={
                    lockStatus.biometricEnabled
                      ? DARK_THEME.accentBright
                      : DARK_THEME.textSecondary
                  }
                  ios_backgroundColor={DARK_THEME.border}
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
                  color={DARK_THEME.accentBright}
                />
                <View style={styles.rowTextBlock}>
                  <Text style={styles.accentRowTitle}>Lock Now</Text>
                </View>
                <MaterialCommunityIcons
                  name="chevron-right"
                  size={20}
                  color={DARK_THEME.accentBright}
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
              setBackupSheetVisible(true);
            }}
            accessibilityRole="button"
          >
            <BareRowIcon name="content-save-outline" />
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>Save Backup</Text>
              <Text style={styles.rowSubtitle} numberOfLines={1}>
                {lastBackup
                  ? `Last saved ${formatShortDate(lastBackup.exportedAt)}`
                  : 'Downloads/TindaApp'}
              </Text>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={20}
              color={DARK_THEME.textMuted}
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
            <BareRowIcon name="download-circle-outline" />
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
                  color={DARK_THEME.textMuted}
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
            <BareRowIcon name="refresh" />
            <View style={styles.rowTextBlock}>
              <Text style={styles.rowTitle}>Update Restock Tips</Text>
              <Text style={styles.rowSubtitle} numberOfLines={1}>
                {workerStatus?.lastCompletedAt
                  ? `Updated ${formatShortDate(workerStatus.lastCompletedAt)}`
                  : 'Not updated yet'}
              </Text>
            </View>
            {refreshingTips ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : (
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={DARK_THEME.textMuted}
              />
            )}
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => {
              hapticSelect();
              setAboutVisible(true);
            }}
            accessibilityRole="button"
          >
            <BareRowIcon name="information-outline" />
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
              color={DARK_THEME.textMuted}
            />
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

      {/* Save Backup Bottom Sheet */}
      <SpringSheet
        visible={backupSheetVisible}
        dismissible={exportingType === null}
        onClose={() => setBackupSheetVisible(false)}
      >
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.sheetTitle}>Save Backup</Text>
            <Text style={styles.sheetSubtitle}>Downloads/TindaApp</Text>
          </View>
          <ScalePressable
            contentStyle={styles.closeBtn}
            disabled={exportingType !== null}
            onPress={() => setBackupSheetVisible(false)}
          >
            <Text style={styles.closeText}>Close</Text>
          </ScalePressable>
        </View>

        {lastBackup ? (
          <View style={styles.lastBackupRow}>
            <Text style={styles.lastBackupText}>
              Last saved: {lastBackup.format === 'SQLITE_DB' ? '.db' : '.csv'} ·{' '}
              {formatBytes(lastBackup.bytesWritten)} ·{' '}
              {formatShortDate(lastBackup.exportedAt)}
            </Text>
          </View>
        ) : null}

        <View style={styles.sheetBody}>
          <Pressable
            style={({ pressed }) => [
              styles.sheetRow,
              pressed && exportingType === null && styles.rowPressed,
            ]}
            disabled={exportingType !== null}
            onPress={() => {
              hapticSelect();
              handleExportFullBackup().catch(() => {});
            }}
          >
            <BareRowIcon name="database-export-outline" />
            <View style={styles.rowTextBlock}>
              <Text style={styles.sheetRowTitle}>Full Backup (.db)</Text>
              <Text style={styles.rowSubtitle}>Complete store copy</Text>
            </View>
            {exportingType === 'db' ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : (
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={DARK_THEME.textMuted}
              />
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
              hapticSelect();
              handleExportCsvBackup().catch(() => {});
            }}
          >
            <BareRowIcon name="file-delimited-outline" />
            <View style={styles.rowTextBlock}>
              <Text style={styles.sheetRowTitle}>Spreadsheet (.csv)</Text>
              <Text style={styles.rowSubtitle}>For Excel or Sheets</Text>
            </View>
            {exportingType === 'csv' ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : (
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={DARK_THEME.textMuted}
              />
            )}
          </Pressable>
        </View>
      </SpringSheet>

      {/* App Info Bottom Sheet */}
      <SpringSheet
        visible={aboutVisible}
        onClose={() => setAboutVisible(false)}
      >
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.sheetTitle}>System & Diagnostics</Text>
            <Text style={styles.sheetSubtitle}>TindaApp v{APP_VERSION}</Text>
          </View>
          <ScalePressable
            contentStyle={styles.closeBtn}
            onPress={() => setAboutVisible(false)}
          >
            <Text style={styles.closeText}>Close</Text>
          </ScalePressable>
        </View>

        <View style={styles.sheetBody}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Version</Text>
            <Text style={styles.infoValue}>v{APP_VERSION}</Text>
          </View>
          <View style={styles.dividerPlain} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Storage</Text>
            <Text style={styles.infoValue}>On this phone</Text>
          </View>
          <View style={styles.dividerPlain} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Stock Check</Text>
            <Text
              style={
                issueCount === 0 ? styles.infoValueOk : styles.infoValueWarn
              }
            >
              {issueCount === 0 ? 'All Good' : `${issueCount} to check`}
            </Text>
          </View>
          <View style={styles.dividerPlain} />

          <Pressable
            style={({ pressed }) => [
              styles.sheetRow,
              pressed && !loadingSample && styles.rowPressed,
            ]}
            disabled={loadingSample}
            onPress={() => {
              hapticSelect();
              confirmLoadSampleSales();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.accentActionText}>
              {loadingSample ? 'Adding sample sales...' : 'Load Sample Sales'}
            </Text>
            {loadingSample ? (
              <ActivityIndicator size="small" color={DARK_THEME.accentBright} />
            ) : (
              <MaterialCommunityIcons
                name="chevron-right"
                size={20}
                color={DARK_THEME.accentBright}
              />
            )}
          </Pressable>
        </View>
      </SpringSheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
  content: {
    paddingTop: 10,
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
    color: DARK_THEME.textMuted,
  },
  group: {
    backgroundColor: DARK_THEME.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
    overflow: 'hidden',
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
    backgroundColor: DARK_THEME.surfaceElevated,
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
    color: DARK_THEME.textPrimary,
  },
  accentRowTitle: {
    fontSize: 15,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.accentBright,
  },
  rowSubtitle: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
  },
  rightAccessory: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rightValue: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textSecondary,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: DARK_THEME.border,
    marginLeft: 52,
  },
  dividerPlain: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: DARK_THEME.border,
    marginHorizontal: 16,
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: DARK_THEME.border,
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
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DARK_THEME.border,
  },
  sheetTitle: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: DARK_THEME.textPrimary,
  },
  sheetSubtitle: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DARK_THEME.borderStrong,
  },
  closeText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
  },
  lastBackupRow: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    backgroundColor: DARK_THEME.accentTranslucent,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DARK_THEME.accentBorder,
  },
  lastBackupText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: DARK_THEME.accentBright,
  },
  sheetBody: {
    paddingTop: 4,
  },
  sheetRow: {
    minHeight: 56,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  sheetRowTitle: {
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: DARK_THEME.textPrimary,
  },
  infoRow: {
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: DARK_THEME.textSecondary,
  },
  infoValue: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.textPrimary,
  },
  infoValueOk: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.okText,
  },
  infoValueWarn: {
    fontSize: 14,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.warnText,
  },
  accentActionText: {
    fontSize: 15,
    fontFamily: FONTS.semiBold,
    color: DARK_THEME.accentBright,
  },
});
