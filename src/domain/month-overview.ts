/**
 * Regras da aba Mês que não dependem de tela nem de banco: quais categorias
 * aparecem no resumo e como descrever a situação de cada uma.
 */
import { formatCents } from './money';
import type { MonthCategorySummaryInput } from './month';

export type OverviewCategory = {
  id: number;
  name: string;
  icon?: string;
  color?: string;
  archivedAt: string | null;
};

export type OverviewSources = {
  /** Planejado do mês, por categoria. */
  budgets: readonly { categoryId: number; plannedCents: number }[];
  /** Gasto do mês, por categoria (do relatório mensal). */
  spending: readonly { categoryId: number; categoryName: string; totalCents: number }[];
  /** Todas as categorias, inclusive arquivadas, na ordem do app. */
  categories: readonly OverviewCategory[];
  /** Categorias marcadas como poupança. */
  savingsIds: ReadonlySet<number>;
};

/**
 * Monta a lista de categorias do resumo do mês:
 * - todas as ativas, na ordem do app;
 * - arquivadas só se tiverem planejado ou gasto no mês;
 * - e, por segurança, qualquer planejado ou gasto cuja categoria não veio na lista.
 */
export function buildMonthCategoryInputs({
  budgets,
  spending,
  categories,
  savingsIds,
}: OverviewSources): MonthCategorySummaryInput[] {
  const planned = new Map(budgets.map((budget) => [budget.categoryId, budget.plannedCents]));
  const spent = new Map(spending.map((item) => [item.categoryId, item.totalCents]));

  const inputs: MonthCategorySummaryInput[] = categories
    .filter(
      (category) =>
        !category.archivedAt ||
        (planned.get(category.id) ?? 0) > 0 ||
        (spent.get(category.id) ?? 0) > 0,
    )
    .map((category) => ({
      categoryId: category.id,
      categoryName: category.name,
      icon: category.icon,
      color: category.color,
      savings: savingsIds.has(category.id),
      plannedCents: planned.get(category.id) ?? 0,
      spentCents: spent.get(category.id) ?? 0,
    }));

  const listed = new Set(inputs.map((input) => input.categoryId));
  for (const budget of budgets) {
    if (listed.has(budget.categoryId)) continue;
    listed.add(budget.categoryId);
    inputs.push({
      categoryId: budget.categoryId,
      categoryName: `Categoria ${budget.categoryId}`,
      savings: savingsIds.has(budget.categoryId),
      plannedCents: budget.plannedCents,
      spentCents: spent.get(budget.categoryId) ?? 0,
    });
  }
  for (const item of spending) {
    if (listed.has(item.categoryId)) continue;
    listed.add(item.categoryId);
    inputs.push({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      savings: savingsIds.has(item.categoryId),
      plannedCents: planned.get(item.categoryId) ?? 0,
      spentCents: item.totalCents,
    });
  }
  return inputs;
}

/** Frase curta ao lado da categoria: quanto sobra, passou ou falta guardar. */
export function categoryBudgetStatus(
  savings: boolean | undefined,
  differenceCents: number,
): { text: string; over: boolean } {
  const amount = formatCents(Math.abs(differenceCents));
  if (savings) {
    if (differenceCents > 0) return { text: `faltam guardar ${amount}`, over: false };
    if (differenceCents === 0) return { text: 'meta atingida ✓', over: false };
    return { text: `guardou ${amount} a mais`, over: false };
  }
  return differenceCents < 0
    ? { text: `passou ${amount}`, over: true }
    : { text: `sobram ${amount}`, over: false };
}
