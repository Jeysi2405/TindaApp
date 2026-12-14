import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import type { ThemeColors } from '../theme/colors';
import { useAppTheme } from '../theme/ThemeContext';
import { FONTS } from '../theme/typography';
import type { UpdateCheckResult } from '../types/models';
import { hapticError, hapticSuccess } from '../utils/haptics';
import { ScalePressable } from './Motion';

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
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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

  const [backdropOpacity] = useState(() => new Animated.Value(0));
  const [sheetSlide] = useState(() => new Animated.Value(120));
  const [sheetScale] = useState(() => new Animated.Value(0.96));
  const [badgePop] = useState(() => new Animated.Value(0.85));

  const [progressAnim] = useState(() => new Animated.Value(0));
  const [shimmerAnim] = useState(() => new Animated.Value(0));

  const [checkScale] = useState(() => new Animated.Value(0));
  const [checkRingScale] = useState(() => new Animated.Value(0.6));
  const [checkRingOpacity] = useState(() => new Animated.Value(0));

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

  useEffect(() => {
    if (phase !== 'ready') return;
    hapticSuccess();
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
              transform: [{ translateY: sheetSlide }, { scale: sheetScale }],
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
              <Text style={styles.versionBadgeTag}>NEW UPDATE</Text>
              <Text style={styles.versionBadgeTitle}>{releaseTitle}</Text>
            </Animated.View>

            {phase !== 'downloading' ? (
              <ScalePressable
                scaleTo={0.94}
                haptic="tap"
                contentStyle={styles.closeBtn}
                onPress={onClose}
              >
                <Text style={styles.closeText}>Later</Text>
              </ScalePressable>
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
                  {updateInfo.releaseNotes || 'Bug fixes and smoother speed.'}
                </Text>
              </ScrollView>

              <ScalePressable
                scaleTo={0.97}
                haptic="medium"
                contentStyle={styles.primaryBtn}
                onPress={() => {
                  handleDownloadAndInstall().catch(() => {});
                }}
              >
                <Text style={styles.primaryBtnText}>
                  {updateInfo.apkDownloadUrl ? 'Update Now' : 'View Release'}
                </Text>
              </ScalePressable>
            </>
          ) : null}

          {phase === 'downloading' ? (
            <View style={styles.progressSection}>
              <View style={styles.progressStatsRow}>
                <Text style={styles.progressPercent}>
                  {pct !== null ? `${pct}%` : 'Downloading...'}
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

              <Text style={styles.readyTitle}>Ready to Install</Text>
              <Text style={styles.readySubtitle}>
                {needsInstallPerm
                  ? 'Allow installs for TindaApp in phone settings, then tap Install.'
                  : downloadedName ?? releaseTitle}
              </Text>

              {downloadedPath ? (
                <ScalePressable
                  scaleTo={0.97}
                  haptic="medium"
                  style={styles.fullWidthWrap}
                  contentStyle={styles.primaryBtn}
                  onPress={() => {
                    triggerInstall(downloadedPath).catch((err) => {
                      hapticError();
                      setErrorMsg(
                        err instanceof Error
                          ? err.message
                          : 'Could not open installer.'
                      );
                      setPhase('error');
                    });
                  }}
                >
                  <Text style={styles.primaryBtnText}>Install Now</Text>
                </ScalePressable>
              ) : null}
            </View>
          ) : null}

          {phase === 'error' ? (
            <View style={styles.errorSection}>
              <Text style={styles.errorText}>
                {errorMsg ?? 'Download failed. Try again.'}
              </Text>
              <ScalePressable
                scaleTo={0.97}
                haptic="tap"
                contentStyle={styles.primaryBtn}
                onPress={() => {
                  handleDownloadAndInstall().catch(() => {});
                }}
              >
                <Text style={styles.primaryBtnText}>Try Again</Text>
              </ScalePressable>
            </View>
          ) : null}
        </Animated.View>
      </Animated.View>
    </Modal>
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
    backgroundColor: theme.accent,
  },
  radarCore: {
    backgroundColor: theme.accentBright,
  },
  backdrop: {
    flex: 1,
    backgroundColor: theme.backdrop,
    justifyContent: 'flex-end',
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 14,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.handle,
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
    backgroundColor: theme.accentTranslucent,
    borderWidth: 1,
    borderColor: theme.accentBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 2,
    flexShrink: 1,
  },
  versionBadgeTag: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.9,
    color: theme.accentBright,
  },
  versionBadgeTitle: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: theme.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.border,
  },
  closeText: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: theme.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaText: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  metaSize: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: theme.textSecondary,
  },
  changelogBox: {
    maxHeight: 160,
    backgroundColor: theme.surfaceSubtle,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },
  changelogLabel: {
    fontSize: 10,
    fontFamily: FONTS.bold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: theme.textSecondary,
    marginBottom: 6,
  },
  changelogText: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    lineHeight: 20,
    color: theme.textPrimary,
  },
  fullWidthWrap: {
    alignSelf: 'stretch',
    marginTop: 6,
  },
  primaryBtn: {
    backgroundColor: theme.accent,
    minHeight: 50,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: FONTS.bold,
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
    fontFamily: FONTS.extraBold,
    color: theme.accentBright,
  },
  progressSpeed: {
    fontSize: 12,
    fontFamily: FONTS.semiBold,
    color: theme.textSecondary,
  },
  progressTrack: {
    height: 12,
    borderRadius: 999,
    backgroundColor: theme.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.border,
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
    backgroundColor: theme.accent,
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
    fontFamily: FONTS.medium,
    color: theme.textSecondary,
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
    backgroundColor: theme.accentTranslucent,
  },
  checkCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.accentDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    color: '#FFFFFF',
    fontSize: 28,
    fontFamily: FONTS.extraBold,
    lineHeight: 32,
  },
  readyTitle: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: theme.textPrimary,
  },
  readySubtitle: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: theme.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorSection: {
    gap: 12,
    paddingVertical: 4,
  },
  errorText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: theme.dangerText,
    lineHeight: 20,
  },
  });
}
