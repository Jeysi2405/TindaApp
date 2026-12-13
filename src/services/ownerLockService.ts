import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';

const SETTING_OWNER_LOCK_KEY = 'owner_lock_config_v1';
const PIN_HASH_ITERATIONS = 2000;

interface StoredOwnerLockRecord {
  enabled: boolean;
  biometricEnabled: boolean;
  pinSalt: string;
  pinHash: string;
  pinLength: number;
  updatedAt: string;
}

export interface OwnerLockStatus {
  enabled: boolean;
  biometricEnabled: boolean;
  pinLength: number;
  updatedAt: string | null;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rightRotate(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

function utf8ToBytes(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      i += 1;
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

/**
 * Pure TypeScript RFC 6234 SHA-256 implementation so PIN hashing works
 * identically on Android Hermes, iOS, Web, and Node.js tests.
 */
export function sha256Hex(message: string): string {
  const data = utf8ToBytes(message);
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        rightRotate(w[i - 15], 7) ^
        rightRotate(w[i - 15], 18) ^
        (w[i - 15] >>> 3);
      const s1 =
        rightRotate(w[i - 2], 17) ^
        rightRotate(w[i - 2], 19) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

function generateSaltHex(length = 32): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

export function hashOwnerPin(pin: string, salt: string): string {
  let digest = sha256Hex(`${salt}:${pin}:tindaapp-pin-v1`);
  for (let i = 0; i < PIN_HASH_ITERATIONS; i += 1) {
    digest = sha256Hex(`${salt}:${digest}`);
  }
  return digest;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function validateOwnerPinFormat(pin: string): void {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('Owner PIN must be 4 to 6 numeric digits.');
  }
}

interface SettingRow {
  value: string;
}

async function loadRawLockRecord(
  db: DatabaseExecutor
): Promise<StoredOwnerLockRecord | null> {
  const row = await db.getFirstAsync<SettingRow>(
    'SELECT value FROM app_settings WHERE key = ?',
    SETTING_OWNER_LOCK_KEY
  );
  if (!row) return null;
  try {
    return JSON.parse(row.value) as StoredOwnerLockRecord;
  } catch {
    return null;
  }
}

export async function getOwnerLockStatus(
  db: DatabaseExecutor
): Promise<OwnerLockStatus> {
  const raw = await loadRawLockRecord(db);
  if (!raw || !raw.enabled) {
    return {
      enabled: false,
      biometricEnabled: false,
      pinLength: 4,
      updatedAt: raw?.updatedAt ?? null,
    };
  }
  return {
    enabled: true,
    biometricEnabled: Boolean(raw.biometricEnabled),
    pinLength: raw.pinLength,
    updatedAt: raw.updatedAt,
  };
}

export async function enableOwnerPinLock(
  db: TransactionalDatabase,
  pin: string,
  biometricEnabled = false
): Promise<OwnerLockStatus> {
  validateOwnerPinFormat(pin);
  const salt = generateSaltHex(32);
  const hash = hashOwnerPin(pin, salt);
  const now = new Date().toISOString();

  const record: StoredOwnerLockRecord = {
    enabled: true,
    biometricEnabled,
    pinSalt: salt,
    pinHash: hash,
    pinLength: pin.length,
    updatedAt: now,
  };

  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      SETTING_OWNER_LOCK_KEY,
      JSON.stringify(record),
      now
    );
  });

  return {
    enabled: true,
    biometricEnabled,
    pinLength: pin.length,
    updatedAt: now,
  };
}

export async function verifyOwnerPin(
  db: DatabaseExecutor,
  candidatePin: string
): Promise<boolean> {
  const raw = await loadRawLockRecord(db);
  if (!raw || !raw.enabled) {
    return true;
  }
  if (!/^\d{4,6}$/.test(candidatePin)) {
    return false;
  }
  const computed = hashOwnerPin(candidatePin, raw.pinSalt);
  return constantTimeEqual(computed, raw.pinHash);
}

export async function setBiometricUnlockEnabled(
  db: TransactionalDatabase,
  biometricEnabled: boolean
): Promise<OwnerLockStatus> {
  const raw = await loadRawLockRecord(db);
  if (!raw || !raw.enabled) {
    throw new Error('Enable Owner PIN lock before toggling biometrics.');
  }

  const now = new Date().toISOString();
  const updated: StoredOwnerLockRecord = {
    ...raw,
    biometricEnabled,
    updatedAt: now,
  };

  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `UPDATE app_settings SET value = ?, updated_at = ? WHERE key = ?`,
      JSON.stringify(updated),
      now,
      SETTING_OWNER_LOCK_KEY
    );
  });

  return {
    enabled: true,
    biometricEnabled,
    pinLength: updated.pinLength,
    updatedAt: now,
  };
}

export async function disableOwnerPinLock(
  db: TransactionalDatabase,
  currentPin: string
): Promise<OwnerLockStatus> {
  const valid = await verifyOwnerPin(db, currentPin);
  if (!valid) {
    throw new Error('Incorrect PIN. Cannot disable Owner Lock.');
  }

  const now = new Date().toISOString();
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      'DELETE FROM app_settings WHERE key = ?',
      SETTING_OWNER_LOCK_KEY
    );
  });

  return {
    enabled: false,
    biometricEnabled: false,
    pinLength: 4,
    updatedAt: now,
  };
}
