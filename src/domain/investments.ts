import { formatCents } from './money';

/** 'deposit' = aporte; 'withdrawal' = retirada. */
export type MovementKind = 'deposit' | 'withdrawal';

type MovementLike = { kind: MovementKind; amountCents: number; date: string };
type ValuationLike = { id: number; valueCents: number; date: string };

export type InvestmentSummary = {
  /** Soma dos aportes. */
  depositsCents: number;
  /** Soma das retiradas. */
  withdrawnCents: number;
  /** Aportes - Retirado. */
  investedCents: number;
  /** Valor da atualização mais recente, ou null se nunca foi atualizado. */
  currentCents: number | null;
  /** Data da atualização mais recente. */
  valuationDate: string | null;
  /** Valor atual - Total investido, ou null sem valor atual. */
  yieldCents: number | null;
  /**
   * Movimentos com data depois da última atualização (ou todos, se nunca
   * houve atualização): o valor atual provavelmente não os inclui.
   */
  movementsAfterValuation: number;
};

/** Atualização mais recente: maior data; no mesmo dia, a registrada por último. */
export function latestValuation<T extends ValuationLike>(valuations: readonly T[]): T | null {
  let latest: T | null = null;
  for (const valuation of valuations) {
    if (
      !latest
      || valuation.date > latest.date
      || (valuation.date === latest.date && valuation.id > latest.id)
    ) {
      latest = valuation;
    }
  }
  return latest;
}

export function summarizeInvestment(
  movements: readonly MovementLike[],
  valuations: readonly ValuationLike[],
): InvestmentSummary {
  let depositsCents = 0;
  let withdrawnCents = 0;
  for (const movement of movements) {
    if (movement.kind === 'deposit') depositsCents += movement.amountCents;
    else withdrawnCents += movement.amountCents;
  }
  const investedCents = depositsCents - withdrawnCents;
  const latest = latestValuation(valuations);
  const movementsAfterValuation = latest
    ? movements.filter((movement) => movement.date > latest.date).length
    : movements.length;
  return {
    depositsCents,
    withdrawnCents,
    investedCents,
    currentCents: latest?.valueCents ?? null,
    valuationDate: latest?.date ?? null,
    yieldCents: latest ? latest.valueCents - investedCents : null,
    movementsAfterValuation,
  };
}

/** Valor com sinal explícito: "+R$ 100,00", "−R$ 50,00" ou "R$ 0,00". */
export function formatSignedCents(cents: number): string {
  if (cents > 0) return `+${formatCents(cents)}`;
  if (cents < 0) return `−${formatCents(-cents)}`;
  return formatCents(0);
}

/** Normaliza o nome para comparar "Caixinha", "caixinha " e "CAIXINHA". */
export function investmentNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

/** Texto do rendimento para listas; nunca depende só de cor. */
export function yieldText(yieldCents: number | null): string {
  if (yieldCents === null) return 'Rendimento: atualize o valor';
  return `Rendimento ${formatSignedCents(yieldCents)}`;
}
