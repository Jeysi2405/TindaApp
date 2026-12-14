import {
  runWriteTransaction,
  type DatabaseExecutor,
  type TransactionalDatabase,
} from '../db/client';

export type PaymentQrProvider = 'GCash' | 'Maya' | 'QRPh' | 'Other';

export const PAYMENT_QR_PROVIDERS: readonly PaymentQrProvider[] = [
  'GCash',
  'Maya',
  'QRPh',
  'Other',
];

export interface PaymentQrConfig {
  imageUri: string;
  provider: PaymentQrProvider;
  accountName: string;
  accountNumber: string;
  updatedAt: string;
}

export interface SavePaymentQrInput {
  imageUri: string;
  provider: PaymentQrProvider;
  accountName?: string;
  accountNumber?: string;
}

const PAYMENT_QR_SETTINGS_KEY = 'store_payment_qr_v1';

const VALID_PROVIDERS: ReadonlySet<string> = new Set<PaymentQrProvider>(
  PAYMENT_QR_PROVIDERS
);

let cachedConfig: PaymentQrConfig | null | undefined;

export function getCachedPaymentQrConfig(): PaymentQrConfig | null | undefined {
  return cachedConfig;
}

export function resetPaymentQrCache(): void {
  cachedConfig = undefined;
}

export async function getPaymentQrConfig(
  db: DatabaseExecutor
): Promise<PaymentQrConfig | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    PAYMENT_QR_SETTINGS_KEY
  );
  if (!row?.value) {
    cachedConfig = null;
    return null;
  }
  try {
    const parsed = JSON.parse(row.value) as Partial<PaymentQrConfig> | null;
    if (!parsed || typeof parsed.imageUri !== 'string' || !parsed.imageUri.trim()) {
      cachedConfig = null;
      return null;
    }
    const provider: PaymentQrProvider =
      typeof parsed.provider === 'string' && VALID_PROVIDERS.has(parsed.provider)
        ? (parsed.provider as PaymentQrProvider)
        : 'GCash';

    const config: PaymentQrConfig = {
      imageUri: parsed.imageUri.trim(),
      provider,
      accountName:
        typeof parsed.accountName === 'string' ? parsed.accountName.trim() : '',
      accountNumber:
        typeof parsed.accountNumber === 'string'
          ? parsed.accountNumber.trim()
          : '',
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
    cachedConfig = config;
    return config;
  } catch {
    cachedConfig = null;
    return null;
  }
}

export async function savePaymentQrConfig(
  db: TransactionalDatabase,
  input: SavePaymentQrInput
): Promise<PaymentQrConfig> {
  const imageUri = input.imageUri.trim();
  if (!imageUri) {
    throw new Error('Please upload a payment QR image first.');
  }
  const provider: PaymentQrProvider = VALID_PROVIDERS.has(input.provider)
    ? input.provider
    : 'GCash';
  const now = new Date().toISOString();
  const config: PaymentQrConfig = {
    imageUri,
    provider,
    accountName: (input.accountName ?? '').trim().slice(0, 60),
    accountNumber: (input.accountNumber ?? '').trim().slice(0, 32),
    updatedAt: now,
  };

  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      PAYMENT_QR_SETTINGS_KEY,
      JSON.stringify(config),
      now
    );
  });

  cachedConfig = config;
  return config;
}

export async function clearPaymentQrConfig(
  db: TransactionalDatabase
): Promise<void> {
  await runWriteTransaction(db, async (txn) => {
    await txn.runAsync(
      'DELETE FROM app_settings WHERE key = ?',
      PAYMENT_QR_SETTINGS_KEY
    );
  });
  cachedConfig = null;
}
