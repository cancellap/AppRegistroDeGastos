import type { MonthCategorySummary } from './month';
import type { Transaction } from '../db/transactions';
import { parseCents } from './money';

/** A partir de quanto do planejado uma categoria merece atenção. */
export const ALERT_THRESHOLD = 0.8;

export type BudgetAlert = {
  categoryId: number;
  categoryName: string;
  percent: number;
  over: boolean;
};

/** Percentual inteiro do planejado já usado; null sem planejado. */
export function usedPercent(spentCents: number, plannedCents: number): number | null {
  if (plannedCents <= 0) return null;
  return Math.floor((spentCents / plannedCents) * 100);
}

/**
 * Categorias de gasto (não poupança) que já usaram 80% ou mais do planejado,
 * da mais apertada para a menos.
 */
export function budgetAlerts(categories: MonthCategorySummary[]): BudgetAlert[] {
  return categories
    .filter((category) => !category.savings && category.plannedCents > 0)
    .map((category) => ({
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      percent: usedPercent(category.spentCents, category.plannedCents) ?? 0,
      over: category.spentCents > category.plannedCents,
    }))
    .filter((alert) => alert.percent >= ALERT_THRESHOLD * 100)
    .sort((a, b) => b.percent - a.percent);
}

/** Aviso depois de salvar, quando o gasto levou a categoria a 80% ou mais. */
export function alertAfterSave(
  categoryName: string,
  beforeCents: number,
  afterCents: number,
  plannedCents: number,
): string | null {
  const before = usedPercent(beforeCents, plannedCents);
  const after = usedPercent(afterCents, plannedCents);
  if (before === null || after === null) return null;
  const limit = ALERT_THRESHOLD * 100;
  if (after < limit) return null;
  if (afterCents > plannedCents) {
    return `${categoryName} passou do planejado (${after}%).`;
  }
  // Só avisa ao cruzar os 80%, para não repetir a cada gasto.
  if (before >= limit) return null;
  return `${categoryName} já usou ${after}% do planejado.`;
}

export type DonutSlice = {
  key: string;
  label: string;
  cents: number;
  /** Fração do total, de 0 a 1. */
  share: number;
  color: string | null;
};

/**
 * Fatias da rosca: as maiores categorias e o resto somado em "Outras",
 * para a rosca nunca ter mais de `maxSlices` cores.
 */
export function donutSlices(
  totals: { key: string; label: string; cents: number; color: string | null }[],
  maxSlices = 6,
): DonutSlice[] {
  const positive = totals.filter((item) => item.cents > 0).sort((a, b) => b.cents - a.cents);
  const total = positive.reduce((sum, item) => sum + item.cents, 0);
  if (total === 0) return [];
  const kept = positive.length > maxSlices ? positive.slice(0, maxSlices - 1) : positive;
  const rest = positive.slice(kept.length);
  const slices = kept.map((item) => ({ ...item, share: item.cents / total }));
  if (rest.length > 0) {
    const cents = rest.reduce((sum, item) => sum + item.cents, 0);
    slices.push({ key: 'outras', label: 'Outras', cents, share: cents / total, color: null });
  }
  return distinctSliceColors(slices);
}

/** Paleta categórica validada para daltonismo, usada quando duas fatias teriam a mesma cor. */
export const CHART_PALETTE = [
  '#257DE0',
  '#F47230',
  '#00B894',
  '#F2A600',
  '#EE7FAC',
  '#008A17',
  '#6A4CE2',
  '#EC4647',
];

function rgb(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function similar(a: string, b: string): boolean {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return a.toLowerCase() === b.toLowerCase();
  const distance = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  return distance < 60;
}

/**
 * Cada fatia mantém a cor da sua categoria; se ela repetir (ou quase) a de uma
 * fatia maior, troca pela primeira cor livre da paleta, para a rosca não ter
 * duas fatias iguais. "Outras" continua sem cor (cinza).
 */
export function distinctSliceColors(slices: DonutSlice[], palette = CHART_PALETTE): DonutSlice[] {
  const used: string[] = [];
  // Cores próprias das outras categorias ficam reservadas para elas.
  const own = slices.map((slice) => slice.color).filter((color): color is string => color !== null);
  return slices.map((slice) => {
    if (slice.color === null && slice.key === 'outras') return slice;
    let color = slice.color;
    if (!color || used.some((other) => similar(other, color as string))) {
      color =
        palette.find(
          (candidate) => ![...used, ...own].some((other) => similar(other, candidate)),
        ) ??
        palette.find((candidate) => !used.some((other) => similar(other, candidate))) ??
        color;
    }
    if (color) used.push(color);
    return { ...slice, color };
  });
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').trim();
}

/**
 * Busca por descrição, categoria ou valor exato ("42,90"), em todos os meses.
 * Ignora acentos e maiúsculas.
 */
export function searchTransactions(items: Transaction[], query: string): Transaction[] {
  const text = normalize(query);
  if (!text) return [];
  const cents = parseCents(query.replace(/^r\$\s*/i, '').replace(/\.(?=\d{3}(\D|$))/g, ''));
  return items.filter((item) => {
    if (cents !== null && item.valueCents === cents) return true;
    if (item.description && normalize(item.description).includes(text)) return true;
    return normalize(item.categoryName).includes(text);
  });
}
