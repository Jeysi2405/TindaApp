import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  downloadUpdateApkAsync,
  installDownloadedApkAsync,
  subscribeApkDownloadProgress,
  type ApkDownloadProgressEvent,
} from '../services/nativeLiteRtBridge';
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { UpdateCheckResult } from '../types/models';
import { hapticError, hapticSuccess } from '../utils/haptics';
import {
  BottomSheet,
  SheetDivider,
  SheetPrimaryButton,
} from './BottomSheet';
import { useReducedMotion } from './Motion';

export interface UpdateModalProps {
  visible: boolean;
  updateInfo: UpdateCheckResult | null;
  onClose: () => void;
}

type UpdatePhase = 'available' | 'downloading' | 'ready' | 'error';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
  if (bytesPerSecond < 1024 * 1024) {
    return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
  }
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

/**
 * Subtle 60fps pulsing radar indicator displayed in Settings while checking for updates.
 */
export function PulsingRadarIcon({ size = 20 }: { size?: number }) {
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [ringAnim] = useState(() => new Animated.Value(0));
  const [coreAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) return;
    const ringLoop = Animated.loop(
      Animated.timing(ringAnim, {
        toValue: 1,
        duration: 1100,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      })
    );
    const coreLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(coreAnim, {
          toValue: 1,
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(coreAnim, {
          toValue: 0,
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    ringLoop.start();
    coreLoop.start();
    return () => {
      ringLoop.stop();
      coreLoop.stop();
    };
  }, [coreAnim, reducedMotion, ringAnim]);

  const ringScale = ringAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 1.35],
  });
  const ringOpacity = ringAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.7, 0.25, 0],
  });
  const coreScale = coreAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.88, 1.12],
  });

  return (
    <View
      style={[styles.radarContainer, { width: size, height: size }]}
      accessibilityLabel="Checking for updates"
    >
      <Animated.View
        style={[
          styles.radarRing,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            opacity: ringOpacity,
            transform: [{ scale: ringScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.radarCore,
          {
            width: size * 0.44,
            height: size * 0.44,
            borderRadius: size * 0.22,
            transform: [{ scale: coreScale }],
          },
        ]}
      />
    </View>
  );
}

export function UpdateModal({
  visible,
  updateInfo,
  onClose,
}: UpdateModalProps) {
  if (!updateInfo) {
    return null;
  }
  return (
    <UpdateModalSheet
      visible={visible}
      updateInfo={updateInfo}
      onClose={onClose}
    />
  );
}

function UpdateModalSheet({
  visible,
  updateInfo,
  onClose,
}: {
  visible: boolean;
  updateInfo: UpdateCheckResult;
  onClose: () => void;
}) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [phase, setPhase] = useState<UpdatePhase>('available');
  const [progress, setProgress] = useState<ApkDownloadProgressEvent>(() => ({
    bytesDownloaded: 0,
    totalBytes: updateInfo.apkSizeBytes ?? 0,
    progress: 0,
    bytesPerSecond: 0,
  }));
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [needsInstallPerm, setNeedsInstallPerm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [trackWidth, setTrackWidth] = useState(280);
  const [progressAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const clamped =
      progress.progress >= 0 ? Math.min(1, progress.progress) : 0.35;
    Animated.timing(progressAnim, {
      toValue: clamped,
      duration: 120,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [progress.progress, progressAnim]);

  const triggerInstall = useCallback(async (filePath: string) => {
    const installRes = await installDownloadedApkAsync(filePath);
    setNeedsInstallPerm(installRes.needsPermission);
  }, []);

  const handleDownloadAndInstall = useCallback(async () => {
    if (!updateInfo.apkDownloadUrl) {
      if (updateInfo.releaseUrl) {
        await Linking.openURL(updateInfo.releaseUrl);
      }
      return;
    }

    const fileName =
      updateInfo.apkFileName ??
      `Tinda App v${updateInfo.latestVersion ?? '1.0.1'}.apk`;

    setPhase('downloading');
    setErrorMsg(null);
    setNeedsInstallPerm(false);

    const subscription = subscribeApkDownloadProgress((event) => {
      setProgress(event);
    });

    try {
      const downloaded = await downloadUpdateApkAsync(
        updateInfo.apkDownloadUrl,
        fileName
      );
      setProgress({
        bytesDownloaded: downloaded.bytesDownloaded,
        totalBytes: downloaded.bytesDownloaded,
        progress: 1,
        bytesPerSecond: progress.bytesPerSecond,
      });
      setDownloadedPath(downloaded.filePath);
      setDownloadedName(downloaded.fileName);
      setPhase('ready');
      hapticSuccess();

      await triggerInstall(downloaded.filePath);
    } catch (err) {
      hapticError();
      setPhase('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not download update. Try again.'
      );
    } finally {
      subscription.remove();
    }
  }, [progress.bytesPerSecond, triggerInstall, updateInfo]);

  const releaseTitle =
    updateInfo.releaseTitle ??
    `Tinda App v${updateInfo.latestVersion ?? updateInfo.currentVersion}`;
  const pct =
    progress.progress >= 0
      ? Math.round(Math.min(1, progress.progress) * 100)
      : null;

  const fillTranslateX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-trackWidth, 0],
  });

  const speedLabel = formatSpeed(progress.bytesPerSecond);

  const footer =
    phase === 'available' ? (
      <SheetPrimaryButton
        label={updateInfo.apkDownloadUrl ? 'Update Now' : 'View Release'}
        onPress={() => {
          handleDownloadAndInstall().catch(() => {});
        }}
      />
    ) : phase === 'ready' && downloadedPath ? (
      <SheetPrimaryButton
        label="Install Now"
        onPress={() => {
          triggerInstall(downloadedPath).catch((err) => {
            hapticError();
            setErrorMsg(
              err instanceof Error ? err.message : 'Could not open installer.'
            );
            setPhase('error');
          });
        }}
      />
    ) : phase === 'error' ? (
      <SheetPrimaryButton
        label="Try Again"
        onPress={() => {
          handleDownloadAndInstall().catch(() => {});
        }}
      />
    ) : undefined;

  return (
    <BottomSheet
      visible={visible}
      title="App Update"
      dismissible={phase !== 'downloading'}
      onClose={onClose}
      footer={footer}
    >
      {/* Clean version summary row */}
      <View style={styles.versionRow}>
        <View style={styles.versionInfo}>
          <Text style={styles.releaseTitle}>{releaseTitle}</Text>
          <Text style={styles.versionMeta}>
            v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
          </Text>
        </View>
        {updateInfo.apkSizeBytes ? (
          <Text style={styles.sizeText}>
            {formatBytes(updateInfo.apkSizeBytes)}
          </Text>
        ) : null}
      </View>

      <SheetDivider />

      {phase === 'available' ? (
        <View style={styles.notesBlock}>
          <Text style={styles.sectionLabel}>What&apos;s New</Text>
          <Text style={styles.notesText}>
            {updateInfo.releaseNotes || 'Bug fixes and smoother speed.'}
          </Text>
        </View>
      ) : null}

      {phase === 'downloading' ? (
        <View style={styles.progressSection}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressPercent}>
              {pct !== null ? `${pct}%` : 'Downloading...'}
            </Text>
            <Text style={styles.progressMeta}>
              {formatBytes(progress.bytesDownloaded)}
              {progress.totalBytes > 0
                ? ` / ${formatBytes(progress.totalBytes)}`
                : ''}
              {speedLabel ? ` · ${speedLabel}` : ''}
            </Text>
          </View>

          <View
            style={styles.progressTrack}
            onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
          >
            <Animated.View
              style={[
                styles.progressFill,
                { transform: [{ translateX: fillTranslateX }] },
              ]}
            />
          </View>
        </View>
      ) : null}

      {phase === 'ready' ? (
        <View style={styles.statusRow}>
          <MaterialCommunityIcons
            name="check-circle-outline"
            size={24}
            color={theme.sheetAccent}
          />
          <View style={styles.statusTextBlock}>
            <Text style={styles.statusTitle}>Ready to Install</Text>
            <Text style={styles.statusSub}>
              {needsInstallPerm
                ? 'Allow installs for TindaApp in phone settings, then tap Install Now.'
                : downloadedName ?? releaseTitle}
            </Text>
          </View>
        </View>
      ) : null}

      {phase === 'error' ? (
        <View style={styles.statusRow}>
          <MaterialCommunityIcons
            name="alert-circle-outline"
            size={24}
            color={theme.dangerText}
          />
          <Text style={styles.errorText}>
            {errorMsg ?? 'Download failed. Try again.'}
          </Text>
        </View>
      ) : null}
    </BottomSheet>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    radarContainer: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    radarRing: {
      position: 'absolute',
      backgroundColor: theme.sheetAccent,
    },
    radarCore: {
      backgroundColor: theme.sheetAccent,
    },
    versionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 14,
      gap: 12,
    },
    versionInfo: {
      flex: 1,
      gap: 2,
    },
    releaseTitle: {
      fontSize: 16,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    versionMeta: {
      fontSize: 13,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    sizeText: {
      fontSize: 13,
      fontFamily: FONTS.semiBold,
      color: theme.textSecondary,
    },
    notesBlock: {
      paddingTop: 14,
      gap: 6,
    },
    sectionLabel: {
      fontSize: 12,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    notesText: {
      fontSize: 14,
      fontFamily: FONTS.regular,
      lineHeight: 21,
      color: theme.textPrimary,
    },
    progressSection: {
      paddingTop: 16,
      paddingBottom: 6,
      gap: 10,
    },
    progressHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: 10,
    },
    progressPercent: {
      fontSize: 22,
      fontFamily: FONTS.extraBold,
      color: theme.sheetAccent,
    },
    progressMeta: {
      fontSize: 12.5,
      fontFamily: FONTS.medium,
      color: theme.textSecondary,
    },
    progressTrack: {
      height: 6,
      borderRadius: 999,
      backgroundColor: theme.sheetInputBg,
      overflow: 'hidden',
      position: 'relative',
    },
    progressFill: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      borderRadius: 999,
      backgroundColor: theme.sheetAccent,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      paddingTop: 16,
      paddingBottom: 4,
    },
    statusTextBlock: {
      flex: 1,
      gap: 3,
    },
    statusTitle: {
      fontSize: 15.5,
      fontFamily: FONTS.bold,
      color: theme.textPrimary,
    },
    statusSub: {
      fontSize: 13,
      fontFamily: FONTS.regular,
      color: theme.textSecondary,
      lineHeight: 19,
    },
    errorText: {
      flex: 1,
      fontSize: 13.5,
      fontFamily: FONTS.medium,
      color: theme.dangerText,
      lineHeight: 20,
    },
  });
}
