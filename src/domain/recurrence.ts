import { isValidMonthString } from './month';

export function daysInMonth(month: string): number {
  if (!isValidMonthString(month)) {
    throw new TypeError('O mês deve estar no formato AAAA-MM.');
  }
  const [year, monthNumber] = month.split('-').map(Number);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][monthNumber - 1];
}

/** Dia da recorrência dentro do mês; dia inexistente (ex.: 31) vira o último dia. */
export function occurrenceDate(month: string, day: number): string {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new TypeError('O dia deve ser um inteiro entre 1 e 31.');
  }
  const clamped = Math.min(day, daysInMonth(month));
  return `${month}-${String(clamped).padStart(2, '0')}`;
}

export function nextMonth(month: string): string {
  if (!isValidMonthString(month)) {
    throw new TypeError('O mês deve estar no formato AAAA-MM.');
  }
  const [year, monthNumber] = month.split('-').map(Number);
  return monthNumber === 12
    ? `${String(year + 1).padStart(4, '0')}-01`
    : `${String(year).padStart(4, '0')}-${String(monthNumber + 1).padStart(2, '0')}`;
}

/** Meses de `start` até `end`, inclusive. Vazio quando `start` vem depois. */
export function monthsBetween(start: string, end: string): string[] {
  const months: string[] = [];
  for (let month = start; month <= end; month = nextMonth(month)) {
    months.push(month);
    if (month === '9999-12') break;
  }
  return months;
}
