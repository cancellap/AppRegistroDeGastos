import type { SQLiteDatabase } from 'expo-sqlite';

import type { QuickLaunchData } from '../db/quick-launch';

/** Na web não há atalhos do ícone nem widget. */
export const quickLaunchSupported = false;

export function shortcutItems(_data: QuickLaunchData): never[] {
  return [];
}

export async function refreshQuickLaunch(_db: SQLiteDatabase): Promise<void> {}

export async function pinQuickLaunchWidget(): Promise<boolean> {
  return false;
}

export function useQuickActionTap(_open: (href: string) => boolean): void {}
