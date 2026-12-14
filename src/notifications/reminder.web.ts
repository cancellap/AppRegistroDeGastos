/** Na web não há lembrete: o navegador não agenda notificações locais. */
import type { ReminderTime } from './time';

export type { ReminderTime };

export const reminderSupported = false;

export async function getReminder(): Promise<ReminderTime | null> {
  return null;
}

export async function setReminder(_time: ReminderTime): Promise<boolean> {
  return false;
}

export async function disableReminder(): Promise<void> {}

export function useReminderTap(_open: () => boolean): void {}

export function configureNotifications(): void {}
