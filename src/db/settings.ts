import type { SQLiteDatabase } from 'expo-sqlite';

/** Chaves das preferências guardadas em `app_settings`. */
export const SETTINGS = {
  /** Card 11: o widget mostra o "Livre para gastar" do mês. Padrão: não. */
  widgetShowsFreeToSpend: 'widget.show_free_to_spend',
  /** Card 12: notificação do resumo do mês. Padrão: ligada. */
  monthlySummaryEnabled: 'monthly_summary.enabled',
  /** Card 12: hora da notificação do resumo (0 a 23). Padrão: 9. */
  monthlySummaryHour: 'monthly_summary.hour',
  /** Card 13: pedir a digital ao abrir o app. Padrão: desligado. */
  appLockEnabled: 'lock.enabled',
} as const;

export type SettingKey = (typeof SETTINGS)[keyof typeof SETTINGS];

export async function getSetting(db: SQLiteDatabase, key: SettingKey): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    key,
  );
  return row?.value ?? null;
}

export async function setSetting(
  db: SQLiteDatabase,
  key: SettingKey,
  value: string,
): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

export async function getFlag(
  db: SQLiteDatabase,
  key: SettingKey,
  fallback = false,
): Promise<boolean> {
  const value = await getSetting(db, key);
  return value === null ? fallback : value === '1';
}

export async function setFlag(db: SQLiteDatabase, key: SettingKey, on: boolean): Promise<void> {
  await setSetting(db, key, on ? '1' : '0');
}

/** Todas as preferências, para o backup. */
export async function getAllSettings(db: SQLiteDatabase): Promise<Record<string, string>> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings ORDER BY key',
  );
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}
