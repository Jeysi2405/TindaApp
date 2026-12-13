# TindaApp Permanent Versioning & Release Rules

Every version update and release in TindaApp MUST strictly follow these rules:

1. **Exact Naming Format**:
   - Release title: `Tinda App vX.Y.Z` (for example: `Tinda App v1.0.1`)
   - Output APK filename: `Tinda App vX.Y.Z.apk` (for example: `Tinda App v1.0.1.apk`)

2. **Strict Single-Digit Rollover Versioning (`X.Y.Z`)**:
   - Only increment the rightmost digit (`Z`) on each update.
   - Each digit (`X`, `Y`, `Z`) can only range from `0` to `9` (never `10` or higher).
   - When a digit reaches `9`, the next update rolls it over to `0` and increments the digit immediately to its left:
     - `v1.0.9` -> `v1.1.0`
     - `v1.1.9` -> `v1.2.0`
     - `v1.9.9` -> `v2.0.0`

3. **Version Bump Workflow**:
   - Always use `npm run bump-version` (`node scripts/bump-version.mjs`) to bump the version across `package.json`, `app.json` (`expo.version` and `expo.android.versionCode`), `src/services/updateCheckService.ts` (`APP_VERSION`), `modules/tinda-litert/android/build.gradle`, and `android/app/build.gradle`.
   - Never manually set multi-digit version segments (e.g., `1.0.10`).

4. **Always Bump & Release After App Changes**:
   - Whenever any change is made to the app, always bump the version with `npm run bump-version`, build the signed release APK as `Tinda App vX.Y.Z.apk`, commit and push to GitHub, and publish the GitHub Release titled `Tinda App vX.Y.Z` with `Tinda App vX.Y.Z.apk` attached.
