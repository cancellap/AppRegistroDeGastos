/** Data local, deliberadamente sem Date.toISOString (que aplica UTC). */
export function localDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Exibe uma data persistida sem convertê-la por fuso horário. */
export function formatDateForDisplay(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export function isValidDateString(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
  );
}

/** Soma dias civis sem converter a data armazenada por fuso horário. */
export function shiftDateString(date: string, days: number): string {
  if (!isValidDateString(date) || !Number.isInteger(days)) {
    throw new TypeError('Informe uma data válida e um número inteiro de dias.');
  }
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(year, month - 1, day + days, 12);
  return localDateString(shifted);
}
