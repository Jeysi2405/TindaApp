# TindaApp

**Offline-first Android POS, commutative SQLite inventory ledger, and on-device LiteRT demand forecasting for solo sari-sari store owners.**

TindaApp treats the embedded SQLite database on the owner's phone as the single source of truth so checkouts, restocks, and AI restock suggestions work with **0ms latency and zero internet connection**.

---

## Key Features

- **Fast One-Handed POS Checkout**
  - Search by product name or barcode, filter by category chips, or scan retail barcodes offline with the phone camera (`expo-camera` — EAN-13, EAN-8, UPC-A/E, Code-128, Code-39, QR, flashlight toggle, and manual fallback).
  - Tap-to-add product grid with inline `- / +` quantity controls, instant subtotal calculation, quick Philippine Peso bill buttons (`Exact`, `₱20`, `₱50`, `₱100`, `₱200`, `₱500`, `₱1000`), and automatic change (`Sukli`) calculation.
  - Daily Summary Header at the top of the home screen showing today's sales revenue, transaction count, and low-stock alert count.

- **Drift-Free SQLite Inventory Ledger**
  - Normalized local SQLite schema (`products`, `sales`, `sale_items`, `stock_movements`, `outbox_mutations`, `demand_forecasts`, `app_settings`) with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA synchronous = FULL`.
  - **Commutative Delta Rule**: stock changes are never overwritten with absolute totals. Every sale (`-qty`), restock (`+qty`), or adjustment (`±qty`) executes `UPDATE products SET current_stock = current_stock + ?` paired with an immutable `stock_movements` ledger entry and `outbox_mutations` sync event inside a single atomic SQLite transaction.
  - Visual **`OUT OF STOCK`**, **`LOW STOCK`**, and **`IN STOCK`** badges, **+ Add Product** modal, one-tap **Quick Restock (`+1`, `+10`, custom)**, and real-time `Ledger: 0 Drift` integrity checks.
  - Ships with an idempotent seed script containing **15 everyday Philippine sari-sari store items** for immediate testing.

- **100% On-Device AI Restock Suggestions (LiteRT + Android WorkManager)**
  - Local SQLite sales aggregation computes 7-day, 14-day, and 30-day sliding windows plus day-of-week demand trends from `sale_items` and `stock_movements`.
  - Custom local Expo module ([modules/tinda-litert](modules/tinda-litert)) integrates **Google AI Edge LiteRT (`1.4.1`)** with a bundled `demand_forecaster.tflite` model loaded via zero-copy memory mapping off the UI thread.
  - **Smart Fallback**: runs LiteRT for products with **14+ days** of sales history and falls back cleanly to a **Weighted Moving Average (WMA)** for brand-new or sparse items.
  - **Android WorkManager** recalculates and caches forecasts in the background so POS checkout never lags.
  - Prioritized **Restock List** showing Current Stock, Predicted 7-Day Demand, Recommended Restock Quantity, Estimated Restock Cost, and one-tap **Mark as Restocked**.

- **Security, Privacy & Local Backups**
  - Strictly parameterized SQLite queries throughout.
  - Zero automatic internet calls and zero store data sent to external servers (only an explicit, manual **"Check for App Updates"** button in Settings).
  - Optional local **Owner PIN (4–6 digits, salted 2,000-round SHA-256)** and **Android Biometrics** (`expo-local-authentication`) protecting Restock Analytics, Sales Ledger, and Owner Settings while keeping POS fast.
  - **Export / Backup Database** to Android **`Downloads/TindaApp/`** (WAL-checkpointed `.db` snapshot and RFC-4180 `.csv` spreadsheet export via `MediaStore.Downloads`).

---

## Download & Install the Android APK (No Play Store Needed)

1. Open the **[GitHub Releases](../../releases)** page of this repository and download the latest `TindaApp-v1.0.0.apk` (or `app-release.apk`) onto your Android phone.
2. Open your phone's **Files** / **Downloads** app and tap the downloaded `.apk` file.
3. If prompted, tap **Settings** and allow **Install unknown apps** for your browser or file manager, then tap **Install**.
4. Open **TindaApp** — the local SQLite database initializes and seeds 15 sample sari-sari items automatically with zero internet required.

*(Optional: To install over USB from a computer with Android Platform Tools installed, run `adb install android/app/build/outputs/apk/release/app-release.apk`.)*

---

## Project Structure

```text
TindaApp/
├── App.tsx                          # Root shell, SQLiteProvider, OwnerLockGate, 5-tab nav
├── app.json                         # Expo config (com.tindaapp.app, icons, splash, plugins)
├── assets/                          # Branded TindaApp icons & splash screen assets
├── modules/
│   └── tinda-litert/                # Local Expo native module (LiteRT, WorkManager, MediaStore backup)
├── src/
│   ├── components/                  # POS cards, Checkout modal, Barcode scanner, Lock gate, TabBar
│   ├── db/                          # SQLite schema v2, migrations, transactional runner, 15-item seed
│   ├── screens/                     # POS, Inventory, Restock Suggestions, Ledger, Settings
│   ├── services/                    # Sales, Inventory deltas, Analytics, LiteRT Forecast, PIN, Backup
│   └── types/                       # TypeScript domain models
└── tests/
    └── tindaapp.test.mjs            # Embedded SQLite integration & security test suite (node:sqlite)
```

---

## Local Development & Verification

### Prerequisites
- Node.js 22+ (tests use Node's built-in `node:sqlite`)
- JDK 21 and Android SDK (for building the Android APK)

### Install & Run Checks
```bash
npm install
npx expo lint
npx tsc --noEmit
npm test
```

### Build the Standalone Installable Android APK (Windows PowerShell)
```powershell
$env:JAVA_HOME = 'C:\Users\Jeyzi\.jdks\jbr-21.0.11'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"

npx expo prebuild --platform android --clean --no-install
Set-Location android
.\gradlew.bat assembleRelease --no-daemon
```

Output APK: `android/app/build/outputs/apk/release/app-release.apk`

*(For a smaller ~35 MB APK targeting modern 64-bit Android phones only, append `-PreactNativeArchitectures=arm64-v8a` to `.\gradlew.bat assembleRelease`.)*
