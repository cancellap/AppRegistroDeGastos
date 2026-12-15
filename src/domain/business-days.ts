/**
 * Dias úteis (Card 12). Dia útil = segunda a sexta, menos os feriados
 * nacionais. Carnaval e Corpus Christi são ponto facultativo e não entram;
 * feriados estaduais e municipais também não. Sábado não conta.
 */

const FIXED_HOLIDAYS = [
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25',
];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), como AAAA-MM-DD. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Feriados nacionais do ano: os fixos e a Sexta-feira Santa. */
export function nationalHolidays(year: number): Set<string> {
  const [, easterMonth, easterDay] = easterSunday(year).split('-').map(Number);
  const goodFriday = new Date(year, easterMonth - 1, easterDay - 2, 12);
  return new Set([
    ...FIXED_HOLIDAYS.map((date) => `${year}-${date}`),
    `${year}-${pad(goodFriday.getMonth() + 1)}-${pad(goodFriday.getDate())}`,
  ]);
}

export function isBusinessDay(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(year, month - 1, day, 12).getDay();
  if (weekday === 0 || weekday === 6) return false;
  return !nationalHolidays(year).has(date);
}

/** O n-ésimo dia útil do mês (AAAA-MM), como AAAA-MM-DD. */
export function nthBusinessDay(month: string, n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 18)
    throw new RangeError('Informe de 1 a 18 dias úteis.');
  const [year, monthNumber] = month.split('-').map(Number);
  let count = 0;
  for (let day = 1; day <= 31; day += 1) {
    const date = `${year}-${pad(monthNumber)}-${pad(day)}`;
    if (new Date(year, monthNumber - 1, day, 12).getMonth() !== monthNumber - 1) break;
    if (isBusinessDay(date)) {
      count += 1;
      if (count === n) return date;
    }
  }
  throw new RangeError('O mês não tem dias úteis suficientes.');
}
