/**
 * Lançamento rápido fora do app (Card 11): atalhos do ícone e widget.
 * Funções puras, testadas sem aparelho.
 */

/** Uso de uma categoria nos últimos dias. */
export type CategoryUsageRow = {
  categoryId: number;
  count: number;
  /** Data (AAAA-MM-DD) do gasto mais recente da categoria. */
  lastDate: string;
  /** Id do gasto mais recente, para desempatar gastos no mesmo dia. */
  lastId: number;
};

export const QUICK_CATEGORY_LIMIT = 3;
/** Janela de uso considerada para escolher as categorias. */
export const QUICK_USAGE_DAYS = 30;

/**
 * As categorias mais usadas, na ordem: mais gastos lançados primeiro; empate
 * vai para a usada mais recentemente. Só entram categorias ativas
 * (`activeIds`, na ordem do app). Se sobrar vaga (pouco histórico), completa
 * com as primeiras categorias da ordem do app.
 */
export function pickQuickCategories(
  usage: readonly CategoryUsageRow[],
  activeIds: readonly number[],
  limit: number = QUICK_CATEGORY_LIMIT,
): number[] {
  const active = new Set(activeIds);
  const ranked = usage
    .filter((row) => active.has(row.categoryId) && row.count > 0)
    .sort(
      (a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate) || b.lastId - a.lastId,
    )
    .map((row) => row.categoryId);
  const picked = ranked.slice(0, limit);
  for (const id of activeIds) {
    if (picked.length >= limit) break;
    if (!picked.includes(id)) picked.push(id);
  }
  return picked;
}

/** Rota do "Novo gasto", com a categoria marcada quando houver. */
export function launchHref(categoryId?: number | null): string {
  return categoryId ? `/lancamento?categoria=${categoryId}` : '/lancamento';
}

/** Link que abre o app no "Novo gasto" (usado pelo widget). */
export function launchUri(scheme: string, categoryId?: number | null): string {
  return `${scheme}://${launchHref(categoryId).slice(1)}`;
}

/**
 * Lê o parâmetro `categoria` da rota. Devolve o id só se for uma categoria
 * ativa; categoria arquivada, apagada ou valor estranho abre sem categoria.
 */
export function parseCategoryParam(
  value: string | string[] | undefined,
  activeIds: readonly number[],
): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return activeIds.includes(id) ? id : null;
}
