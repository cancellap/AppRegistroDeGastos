export type ReminderTime = { hour: number; minute: number };

/** { hour: 21, minute: 0 } → "21:00". */
export function formatTime({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
