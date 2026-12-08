/** Valida um mês civil no formato persistido AAAA-MM, sem conversão por fuso. */
export function isValidMonthString(month: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return false;
  return Number(month.slice(0, 4)) > 0;
}

/**
 * Extrai o mês de uma data civil AAAA-MM-DD sem construir um Date nem aplicar
 * regras de fuso horário.
 */
export function monthFromDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new TypeError('A data deve estar no formato AAAA-MM-DD.');
  }

  const [yearText, monthText, dayText] = date.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31, leapYear ? 29 : 28, 31, 30, 31, 30,
    31, 31, 30, 31, 30, 31,
  ][month - 1];

  if (year === 0 || !daysInMonth || day < 1 || day > daysInMonth) {
    throw new TypeError('A data deve ser uma data civil válida.');
  }

  return `${yearText}-${monthText}`;
}

/** Limites textuais inclusivo/exclusivo adequados aos índices de data. */
export function monthDateRange(month: string): { start: string; end: string } {
  if (!isValidMonthString(month)) {
    throw new TypeError('O mês deve estar no formato AAAA-MM.');
  }

  const [yearText, monthText] = month.split('-');
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  const next = monthNumber === 12
    ? `${String(year + 1).padStart(4, '0')}-01`
    : `${yearText}-${String(monthNumber + 1).padStart(2, '0')}`;

  // Não existem datas civis válidas além de 9999-12; esse limite textual
  // mantém também esse mês consultável sem inventar um ano de cinco dígitos.
  return {
    start: `${month}-01`,
    end: year === 9999 && monthNumber === 12 ? '9999-12-32' : `${next}-01`,
  };
}
