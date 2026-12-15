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
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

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
  const next =
    monthNumber === 12
      ? `${String(year + 1).padStart(4, '0')}-01`
      : `${yearText}-${String(monthNumber + 1).padStart(2, '0')}`;

  // Não existem datas civis válidas além de 9999-12; esse limite textual
  // mantém também esse mês consultável sem inventar um ano de cinco dígitos.
  return {
    start: `${month}-01`,
    end: year === 9999 && monthNumber === 12 ? '9999-12-32' : `${next}-01`,
  };
}

export type MonthCategorySummaryInput = {
  categoryId: number;
  categoryName: string;
  plannedCents: number;
  spentCents: number;
  savings?: boolean;
  icon?: string;
  color?: string;
};

export type MonthCategorySummary = MonthCategorySummaryInput & {
  differenceCents: number;
  collapsed: boolean;
};

export type MonthSummary = {
  plannedCents: number;
  spentCents: number;
  incomeCents: number;
  differenceCents: number;
  unplannedCents: number;
  freeToSpendCents: number;
  categories: MonthCategorySummary[];
};

export function isSavingsCategory(name: string): boolean {
  return name.normalize('NFC').toLocaleLowerCase('pt-BR').startsWith('poupança');
}

export function calculateMonthSummary(
  incomeCents: number,
  categories: MonthCategorySummaryInput[],
): MonthSummary {
  const plannedCents = categories.reduce((total, category) => total + category.plannedCents, 0);
  const spentCents = categories.reduce((total, category) => total + category.spentCents, 0);
  const freeToSpendCents = categories.reduce((total, category) => {
    if (category.savings ?? isSavingsCategory(category.categoryName)) return total;
    return total + category.plannedCents - category.spentCents;
  }, 0);
  const detailed = categories.map((category) => ({
    ...category,
    savings: category.savings ?? isSavingsCategory(category.categoryName),
    differenceCents: category.plannedCents - category.spentCents,
    collapsed: category.plannedCents === 0 && category.spentCents === 0,
  }));
  // Guardar mais do que o planejado numa categoria de poupança não é estouro.
  const overstated = detailed
    .filter((category) => category.differenceCents < 0 && !category.savings)
    .sort((a, b) => a.differenceCents - b.differenceCents);
  const overstatedIds = new Set(overstated.map((category) => category.categoryId));
  const ordered = [
    ...overstated,
    ...detailed.filter(
      (category) => !overstatedIds.has(category.categoryId) && !category.collapsed,
    ),
    ...detailed.filter((category) => !overstatedIds.has(category.categoryId) && category.collapsed),
  ];

  return {
    plannedCents,
    spentCents,
    incomeCents,
    differenceCents: plannedCents - spentCents,
    unplannedCents: incomeCents - plannedCents,
    freeToSpendCents,
    categories: ordered,
  };
}

/** Nomes dos meses em minúsculas, de janeiro (índice 0) a dezembro. */
export const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2026-11" → "novembro". */
export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "2026-11" → "Novembro 2026". */
export function monthTitle(month: string): string {
  return `${capitalize(monthName(month))} ${month.slice(0, 4)}`;
}

/** "2026-11" → "novembro de 2026". */
export function monthLabel(month: string): string {
  return `${monthName(month)} de ${month.slice(0, 4)}`;
}

/** "2026-11" → "Novembro de 2026". */
export function monthLongTitle(month: string): string {
  return capitalize(monthLabel(month));
}

export function shiftMonthString(month: string, offset: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
