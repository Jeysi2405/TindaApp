import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Validates that a version string strictly follows single-digit X.Y.Z (each digit 0-9).
 */
export function parseStrictVersion(version) {
  const match = /^([0-9])\.([0-9])\.([0-9])$/.exec(String(version).trim());
  if (!match) {
    throw new Error(
      `Invalid TindaApp version "${version}". Each segment X, Y, Z must be a single digit 0-9 (e.g. 1.0.1).`
    );
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Increments the rightmost digit with strict base-10 single-digit rollover:
 * 1.0.0 -> 1.0.1, 1.0.9 -> 1.1.0, 1.1.9 -> 1.2.0, 1.9.9 -> 2.0.0.
 */
export function computeNextStrictVersion(currentVersion) {
  const [major, minor, patch] = parseStrictVersion(currentVersion);
  if (patch < 9) {
    return `${major}.${minor}.${patch + 1}`;
  }
  if (minor < 9) {
    return `${major}.${minor + 1}.0`;
  }
  if (major < 9) {
    return `${major + 1}.0.0`;
  }
  throw new Error('Maximum single-digit version 9.9.9 reached.');
}

export function formatReleaseTitle(version) {
  parseStrictVersion(version);
  return `Tinda App v${version}`;
}

export function formatApkFileName(version) {
  parseStrictVersion(version);
  return `Tinda App v${version}.apk`;
}

export function parseGitHubOwnerRepo(remoteUrl) {
  const trimmed = remoteUrl.trim();
  const httpsMatch = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i.exec(trimmed);
  if (!httpsMatch) {
    throw new Error(`Unable to parse GitHub owner/repo from remote URL: ${trimmed}`);
  }
  return `${httpsMatch[1]}/${httpsMatch[2]}`;
}

function readGitOriginOwnerRepo() {
  try {
    const remote = execSync('git remote get-url origin', {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
    return parseGitHubOwnerRepo(remote);
  } catch {
    return null;
  }
}

function replaceOrThrow(content, pattern, replacement, fileLabel) {
  if (!pattern.test(content)) {
    throw new Error(`Expected pattern ${pattern} not found in ${fileLabel}`);
  }
  return content.replace(pattern, replacement);
}

function runBump({ dryRun = false, checkOnly = false } = {}) {
  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const appJsonPath = path.join(ROOT_DIR, 'app.json');
  const updateSvcPath = path.join(ROOT_DIR, 'src/services/updateCheckService.ts');
  const moduleGradlePath = path.join(
    ROOT_DIR,
    'modules/tinda-litert/android/build.gradle'
  );
  const appGradlePath = path.join(ROOT_DIR, 'android/app/build.gradle');

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

  const currentVersion = pkg.version;
  parseStrictVersion(currentVersion);
  parseStrictVersion(appJson.expo.version);

  if (appJson.expo.version !== currentVersion) {
    throw new Error(
      `Version mismatch: package.json=${currentVersion}, app.json=${appJson.expo.version}`
    );
  }

  const currentCode = Number(appJson.expo.android?.versionCode ?? 1);
  if (!Number.isInteger(currentCode) || currentCode < 1) {
    throw new Error(`Invalid android.versionCode: ${currentCode}`);
  }

  const originRepo = readGitOriginOwnerRepo();

  if (checkOnly) {
    console.log(
      `[check] Current version: ${formatReleaseTitle(currentVersion)} (versionCode ${currentCode})`
    );
    if (originRepo) {
      console.log(`[check] Origin GitHub repo: ${originRepo}`);
    }
    return;
  }

  const nextVersion = computeNextStrictVersion(currentVersion);
  const nextCode = currentCode + 1;
  const releaseTitle = formatReleaseTitle(nextVersion);
  const apkFileName = formatApkFileName(nextVersion);

  console.log(`Bumping TindaApp: v${currentVersion} (code ${currentCode}) -> v${nextVersion} (code ${nextCode})`);
  console.log(`Release title: ${releaseTitle}`);
  console.log(`Output APK:    ${apkFileName}`);

  if (dryRun) {
    console.log('[dry-run] No files modified.');
    return;
  }

  // 1. package.json
  pkg.version = nextVersion;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

  // 2. app.json
  appJson.expo.version = nextVersion;
  appJson.expo.android = appJson.expo.android ?? {};
  appJson.expo.android.versionCode = nextCode;
  if (originRepo) {
    appJson.expo.extra = appJson.expo.extra ?? {};
    appJson.expo.extra.githubRepo = originRepo;
  }
  fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`, 'utf8');

  // 3. src/services/updateCheckService.ts
  let updateSvc = fs.readFileSync(updateSvcPath, 'utf8');
  updateSvc = replaceOrThrow(
    updateSvc,
    /export const APP_VERSION = '[^']+';/,
    `export const APP_VERSION = '${nextVersion}';`,
    'src/services/updateCheckService.ts'
  );
  if (originRepo && /export const DEFAULT_GITHUB_REPO = '[^']+';/.test(updateSvc)) {
    updateSvc = updateSvc.replace(
      /export const DEFAULT_GITHUB_REPO = '[^']+';/,
      `export const DEFAULT_GITHUB_REPO = '${originRepo}';`
    );
  }
  fs.writeFileSync(updateSvcPath, updateSvc, 'utf8');

  // 4. modules/tinda-litert/android/build.gradle
  if (fs.existsSync(moduleGradlePath)) {
    let modGradle = fs.readFileSync(moduleGradlePath, 'utf8');
    modGradle = modGradle.replace(/version = '[^']+'/, `version = '${nextVersion}'`);
    modGradle = modGradle.replace(/versionCode \d+/, `versionCode ${nextCode}`);
    modGradle = modGradle.replace(/versionName "[^"]+"/, `versionName "${nextVersion}"`);
    fs.writeFileSync(moduleGradlePath, modGradle, 'utf8');
  }

  // 5. android/app/build.gradle (if prebuilt android/ exists)
  if (fs.existsSync(appGradlePath)) {
    let appGradle = fs.readFileSync(appGradlePath, 'utf8');
    appGradle = replaceOrThrow(
      appGradle,
      /versionCode \d+/,
      `versionCode ${nextCode}`,
      'android/app/build.gradle'
    );
    appGradle = replaceOrThrow(
      appGradle,
      /versionName "[^"]+"/,
      `versionName "${nextVersion}"`,
      'android/app/build.gradle'
    );
    fs.writeFileSync(appGradlePath, appGradle, 'utf8');
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const args = new Set(process.argv.slice(2));
  runBump({
    dryRun: args.has('--dry-run'),
    checkOnly: args.has('--check'),
  });
}
