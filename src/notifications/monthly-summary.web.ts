import type { SQLiteDatabase } from 'expo-sqlite';

/** Na web não há notificações locais: o resumo do mês não existe. */
export const DEFAULT_SUMMARY_HOUR = 9;

export type SummarySettings = { enabled: boolean; hour: number };

export async function getSummarySettings(_db: SQLiteDatabase): Promise<SummarySettings> {
  return { enabled: false, hour: DEFAULT_SUMMARY_HOUR };
}

export async function syncMonthlySummary(_db: SQLiteDatabase): Promise<number> {
  return 0;
}

export async function syncMonthlySummarySafely(_db: SQLiteDatabase): Promise<void> {}

export async function setSummarySettings(
  _db: SQLiteDatabase,
  _next: SummarySettings,
): Promise<boolean> {
  return false;
}

export function useMonthlySummaryTap(_open: (month: string) => boolean): void {}
