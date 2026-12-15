const { withGradleProperties } = require('expo/config-plugins');

const OPTIMIZED_PROPERTIES = [
  // Ship only real Android device ABIs (drop emulator-only x86 / x86_64)
  { key: 'reactNativeArchitectures', value: 'arm64-v8a,armeabi-v7a' },
  // Compress native .so libraries inside the APK (~55-60% smaller download)
  { key: 'expo.useLegacyPackaging', value: 'true' },
  // Strip unused Android resources alongside R8 minification in release builds
  { key: 'android.enableShrinkResourcesInReleaseBuilds', value: 'true' },
  // Disable unused Fresco animated GIF native decoder
  { key: 'expo.gif.enabled', value: 'false' },
];

/**
 * Keeps release APK downloads lean across prebuilds by excluding emulator ABIs,
 * compressing native libraries, shrinking unused Android resources, and
 * disabling unused GIF native decoders.
 */
module.exports = function withAndroidSizeOptimization(config) {
  return withGradleProperties(config, (cfg) => {
    for (const { key, value } of OPTIMIZED_PROPERTIES) {
      const existing = cfg.modResults.find(
        (item) => item.type === 'property' && item.key === key
      );
      if (existing) {
        existing.value = value;
      } else {
        cfg.modResults.push({ type: 'property', key, value });
      }
    }
    return cfg;
  });
};
