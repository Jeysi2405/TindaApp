const {
  AndroidConfig,
  withAndroidColors,
  withAndroidManifest,
  withAndroidStyles,
  withMainActivity,
} = require('expo/config-plugins');

/**
 * Forces Dark Mode across Android system chrome, AppCompat night mode,
 * splash screen colors, and status/navigation bars regardless of OS settings.
 */
module.exports = function withDarkModeAndroid(config) {
  config = withAndroidColors(config, (cfg) => {
    let xml = cfg.modResults;
    xml = AndroidConfig.Colors.assignColorValue(xml, {
      name: 'splashscreen_background',
      value: '#0A1210',
    });
    xml = AndroidConfig.Colors.assignColorValue(xml, {
      name: 'iconBackground',
      value: '#0A1210',
    });
    xml = AndroidConfig.Colors.assignColorValue(xml, {
      name: 'colorPrimary',
      value: '#14B8A6',
    });
    xml = AndroidConfig.Colors.assignColorValue(xml, {
      name: 'colorPrimaryDark',
      value: '#0A0F0E',
    });
    cfg.modResults = xml;
    return cfg;
  });

  config = withAndroidStyles(config, (cfg) => {
    let xml = cfg.modResults;
    const appTheme = (xml.resources?.style ?? []).find(
      (s) => s?.$?.name === 'AppTheme'
    );
    if (appTheme && appTheme.$) {
      appTheme.$.parent = 'Theme.AppCompat.NoActionBar';
    }

    const parent = AndroidConfig.Styles.getAppThemeGroup();
    const entries = [
      { name: 'android:windowBackground', value: '#0A0F0E' },
      { name: 'android:statusBarColor', value: '#0A0F0E' },
      { name: 'android:navigationBarColor', value: '#0A0F0E' },
      { name: 'android:windowLightStatusBar', value: 'false' },
      { name: 'android:windowLightNavigationBar', value: 'false', targetApi: '27' },
      { name: 'colorPrimary', value: '#14B8A6' },
      { name: 'colorAccent', value: '#14B8A6' },
    ];
    for (const entry of entries) {
      xml = AndroidConfig.Styles.assignStylesValue(xml, {
        add: true,
        parent,
        name: entry.name,
        value: entry.value,
        targetApi: entry.targetApi,
      });
    }
    cfg.modResults = xml;
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:forceDarkAllowed'] = 'false';
    return cfg;
  });

  config = withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('AppCompatDelegate')) {
      src = src.replace(
        'import android.os.Bundle',
        'import android.os.Bundle\nimport androidx.appcompat.app.AppCompatDelegate'
      );
      src = src.replace(
        'setTheme(R.style.AppTheme);',
        'AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_YES)\n    setTheme(R.style.AppTheme);'
      );
      cfg.modResults.contents = src;
    }
    return cfg;
  });

  return config;
};
