import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  ScrollView,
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
import { DARK_THEME } from '../theme/colors';
import type { UpdateCheckResult } from '../types/models';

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
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '—';
  if (bytesPerSecond < 1024 * 1024) {
    return `${(bytesPerSecond / 1024).toFixed(0)} KB/s`;
  }
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

/**
 * 60fps pulsing radar indicator displayed while checking for updates.
 */
export function PulsingRadarIcon({ size = 22 }: { size?: number }) {
  const [ringAnim] = useState(() => new Animated.Value(0));
  const [coreAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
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
  }, [coreAnim, ringAnim]);

  const ringScale = ringAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 1.35],
  });
  const ringOpacity = ringAnim.interpolate({
    inputRange: [0, 0.7, 1],
    outputRange: [0.75, 0.25, 0],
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
  if (!visible || !updateInfo) {
    return null;
  }
  return <UpdateModalSheet updateInfo={updateInfo} onClose={onClose} />;
}

function UpdateModalSheet({
  updateInfo,
  onClose,
}: {
  updateInfo: UpdateCheckResult;
  onClose: () => void;
}) {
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

  // Spring entrance animations (60fps native driver)
  const [backdropOpacity] = useState(() => new Animated.Value(0));
  const [sheetSlide] = useState(() => new Animated.Value(120));
  const [sheetScale] = useState(() => new Animated.Value(0.96));
  const [badgePop] = useState(() => new Animated.Value(0.85));

  // Progress & shimmer animations (60fps native driver)
  const [progressAnim] = useState(() => new Animated.Value(0));
  const [shimmerAnim] = useState(() => new Animated.Value(0));

  // Checkmark completion animations (60fps native driver)
  const [checkScale] = useState(() => new Animated.Value(0));
  const [checkRingScale] = useState(() => new Animated.Value(0.6));
  const [checkRingOpacity] = useState(() => new Animated.Value(0));

  // Play spring entrance animation on mount
  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(sheetSlide, {
        toValue: 0,
        damping: 20,
        stiffness: 240,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.spring(sheetScale, {
        toValue: 1,
        damping: 18,
        stiffness: 220,
        useNativeDriver: true,
      }),
      Animated.spring(badgePop, {
        toValue: 1,
        damping: 12,
        stiffness: 240,
        delay: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdropOpacity, badgePop, sheetScale, sheetSlide]);

  // Shimmer loop during downloading
  useEffect(() => {
    if (phase !== 'downloading') return;
    shimmerAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(shimmerAnim, {
        toValue: 1,
        duration: 1100,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [phase, shimmerAnim]);

  // Animate progress bar smoothly when progress updates
  useEffect(() => {
    const clamped = progress.progress >= 0 ? Math.min(1, progress.progress) : 0.35;
    Animated.timing(progressAnim, {
      toValue: clamped,
      duration: 120,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [progress.progress, progressAnim]);

  // Checkmark pop animation when ready
  useEffect(() => {
    if (phase !== 'ready') return;
    checkScale.setValue(0);
    checkRingScale.setValue(0.7);
    checkRingOpacity.setValue(0.8);

    Animated.parallel([
      Animated.spring(checkScale, {
        toValue: 1,
        friction: 5,
        tension: 180,
        useNativeDriver: true,
      }),
      Animated.timing(checkRingScale, {
        toValue: 1.55,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(checkRingOpacity, {
        toValue: 0,
        duration: 600,
        useNativeDriver: true,
      }),
    ]).start();
  }, [checkRingOpacity, checkRingScale, checkScale, phase]);

  const triggerInstall = useCallback(async (filePath: string) => {
    const installRes = await installDownloadedApkAsync(filePath);
    setNeedsInstallPerm(installRes.needsPermission);
  }, []);

  const handleDownloadAndInstall = useCallback(async () => {
    if (!updateInfo) return;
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

      // Immediately launch the Android package installer via FileProvider
      await triggerInstall(downloaded.filePath);
    } catch (err) {
      setPhase('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to download the update right now.'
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

  const shimmerTranslateX = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-90, trackWidth + 90],
  });

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => {
        if (phase !== 'downloading') onClose();
      }}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable
          style={styles.scrim}
          onPress={() => {
            if (phase !== 'downloading') onClose();
          }}
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              transform: [
                { translateY: sheetSlide },
                { scale: sheetScale },
              ],
            },
          ]}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            <Animated.View
              style={[
                styles.versionBadge,
                { transform: [{ scale: badgePop }] },
              ]}
            >
              <Text style={styles.versionBadgeTag}>UPDATE AVAILABLE</Text>
              <Text style={styles.versionBadgeTitle}>{releaseTitle}</Text>
            </Animated.View>

            {phase !== 'downloading' ? (
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <Text style={styles.closeText}>Later</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.metaRow}>
            <Text style={styles.metaText}>
              v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
            </Text>
            {updateInfo.apkSizeBytes ? (
              <Text style={styles.metaSize}>
                {formatBytes(updateInfo.apkSizeBytes)}
              </Text>
            ) : null}
          </View>

          {phase === 'available' ? (
            <>
              <ScrollView style={styles.changelogBox} bounces={false}>
                <Text style={styles.changelogLabel}>What&apos;s New</Text>
                <Text style={styles.changelogText}>
                  {updateInfo.releaseNotes ||
                    'Includes performance improvements, offline reliability upgrades, and bug fixes.'}
                </Text>
              </ScrollView>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={() => {
                  handleDownloadAndInstall().catch(() => {});
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {updateInfo.apkDownloadUrl
                    ? 'Download & Install Update'
                    : 'View Release on GitHub'}
                </Text>
              </Pressable>
            </>
          ) : null}

          {phase === 'downloading' ? (
            <View style={styles.progressSection}>
              <View style={styles.progressStatsRow}>
                <Text style={styles.progressPercent}>
                  {pct !== null ? `${pct}%` : 'Downloading…'}
                </Text>
                <Text style={styles.progressSpeed}>
                  {formatSpeed(progress.bytesPerSecond)}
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
                <Animated.View
                  style={[
                    styles.shimmerBeam,
                    { transform: [{ translateX: shimmerTranslateX }] },
                  ]}
                />
              </View>

              <Text style={styles.progressBytes}>
                {formatBytes(progress.bytesDownloaded)}
                {progress.totalBytes > 0
                  ? ` / ${formatBytes(progress.totalBytes)}`
                  : ''}
              </Text>
            </View>
          ) : null}

          {phase === 'ready' ? (
            <View style={styles.readySection}>
              <View style={styles.checkWrap}>
                <Animated.View
                  style={[
                    styles.checkPulseRing,
                    {
                      opacity: checkRingOpacity,
                      transform: [{ scale: checkRingScale }],
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.checkCircle,
                    { transform: [{ scale: checkScale }] },
                  ]}
                >
                  <Text style={styles.checkMark}>✓</Text>
                </Animated.View>
              </View>

              <Text style={styles.readyTitle}>APK Ready to Install</Text>
              <Text style={styles.readySubtitle}>
                {needsInstallPerm
                  ? 'Allow "Install unknown apps" for TindaApp in Settings, then tap Install below.'
                  : downloadedName ?? releaseTitle}
              </Text>

              {downloadedPath ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    styles.fullWidthBtn,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => {
                    triggerInstall(downloadedPath).catch((err) => {
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'Unable to open Android installer.'
                      );
                      setPhase('error');
                    });
                  }}
                >
                  <Text style={styles.primaryBtnText}>Install Update Now</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {phase === 'error' ? (
            <View style={styles.errorSection}>
              <Text style={styles.errorText}>
                {errorMsg ?? 'Download could not complete.'}
              </Text>
              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.btnPressed,
                ]}
                onPress={() => {
                  handleDownloadAndInstall().catch(() => {});
                }}
              >
                <Text style={styles.primaryBtnText}>Retry Download</Text>
              </Pressable>
            </View>
          ) : null}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  radarContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRing: {
    position: 'absolute',
    backgroundColor: DARK_THEME.accent,
  },
  radarCore: {
    backgroundColor: DARK_THEME.accentBright,
  },
  backdrop: {
    flex: 1,
    backgroundColor: DARK_THEME.backdrop,
    justifyContent: 'flex-end',
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    backgroundColor: DARK_THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: DARK_THEME.borderStrong,
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 14,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: DARK_THEME.handle,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 4,
  },
  versionBadge: {
    backgroundColor: DARK_THEME.accentTranslucent,
    borderWidth: 1,
    borderColor: DARK_THEME.accentBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 2,
    flexShrink: 1,
  },
  versionBadgeTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: DARK_THEME.accentBright,
  },
  versionBadgeTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: DARK_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaText: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_THEME.textPrimary,
  },
  metaSize: {
    fontSize: 13,
    fontWeight: '600',
    color: DARK_THEME.textSecondary,
  },
  changelogBox: {
    maxHeight: 160,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
  },
  changelogLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: DARK_THEME.textSecondary,
    marginBottom: 6,
  },
  changelogText: {
    fontSize: 14,
    lineHeight: 20,
    color: DARK_THEME.textPrimary,
  },
  primaryBtn: {
    backgroundColor: DARK_THEME.accentDeep,
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  fullWidthBtn: {
    alignSelf: 'stretch',
    marginTop: 6,
  },
  btnPressed: {
    opacity: 0.88,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  progressSection: {
    paddingVertical: 8,
    gap: 10,
  },
  progressStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  progressPercent: {
    fontSize: 22,
    fontWeight: '800',
    color: DARK_THEME.accentBright,
  },
  progressSpeed: {
    fontSize: 13,
    fontWeight: '700',
    color: DARK_THEME.textSecondary,
  },
  progressTrack: {
    height: 12,
    borderRadius: 999,
    backgroundColor: DARK_THEME.surfaceSubtle,
    borderWidth: 1,
    borderColor: DARK_THEME.border,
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
    backgroundColor: DARK_THEME.accent,
  },
  shimmerBeam: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 72,
    backgroundColor: 'rgba(255, 255, 255, 0.34)',
    borderRadius: 999,
  },
  progressBytes: {
    fontSize: 12,
    fontWeight: '600',
    color: DARK_THEME.textSecondary,
    textAlign: 'right',
  },
  readySection: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 8,
  },
  checkWrap: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  checkPulseRing: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: DARK_THEME.accentTranslucent,
  },
  checkCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: DARK_THEME.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 32,
  },
  readyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: DARK_THEME.textPrimary,
  },
  readySubtitle: {
    fontSize: 13,
    color: DARK_THEME.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorSection: {
    gap: 12,
    paddingVertical: 4,
  },
  errorText: {
    fontSize: 14,
    fontWeight: '600',
    color: DARK_THEME.dangerText,
    lineHeight: 20,
  },
});
