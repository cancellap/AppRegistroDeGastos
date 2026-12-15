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
      !latest ||
      valuation.date > latest.date ||
      (valuation.date === latest.date && valuation.id > latest.id)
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

type PortfolioInput = { id: number; summary: InvestmentSummary };

export type PortfolioItem = {
  id: number;
  /** Valor atual; sem atualização, o total investido (estimado). */
  valueCents: number;
  /** true quando o valor vem do total investido por falta de atualização. */
  estimated: boolean;
  /** Fatia do patrimônio, de 0 a 1. */
  share: number;
};

export type Portfolio = {
  /** Soma dos valores (valor atual ou, sem atualização, o investido). */
  totalCents: number;
  /** Soma do total investido de todos os investimentos. */
  investedCents: number;
  /** Soma dos rendimentos dos investimentos que têm valor atual. */
  yieldCents: number;
  /** Rendimento sobre o investido dos que têm valor atual (0,05 = 5%); null se não houver base. */
  yieldRate: number | null;
  /** Quantos investimentos ainda não têm valor atual. */
  withoutValuation: number;
  /** Um item por investimento, do maior para o menor valor. */
  items: PortfolioItem[];
};

/**
 * Consolida os investimentos: total = investido + rendimento, então os
 * números do painel sempre fecham com a soma da lista.
 */
export function summarizePortfolio(investments: readonly PortfolioInput[]): Portfolio {
  let totalCents = 0;
  let investedCents = 0;
  let yieldCents = 0;
  let valuedInvestedCents = 0;
  let positiveCents = 0;
  let withoutValuation = 0;
  const values = investments.map(({ id, summary }) => {
    const estimated = summary.currentCents === null;
    const valueCents = summary.currentCents ?? summary.investedCents;
    totalCents += valueCents;
    investedCents += summary.investedCents;
    if (estimated) withoutValuation += 1;
    else {
      yieldCents += summary.yieldCents ?? 0;
      valuedInvestedCents += summary.investedCents;
    }
    if (valueCents > 0) positiveCents += valueCents;
    return { id, valueCents, estimated };
  });
  const items = values
    .map((item) => ({
      ...item,
      share: positiveCents > 0 && item.valueCents > 0 ? item.valueCents / positiveCents : 0,
    }))
    .sort((a, b) => b.valueCents - a.valueCents);
  return {
    totalCents,
    investedCents,
    yieldCents,
    yieldRate: valuedInvestedCents > 0 ? yieldCents / valuedInvestedCents : null,
    withoutValuation,
    items,
  };
}

/**
 * Fração como percentual em pt-BR com uma casa (0,125 → "12,5%"). Valores
 * acima de zero e abaixo de 0,1% viram "<0,1%", para o investimento pequeno
 * não parecer zerado.
 */
export function formatPercent(fraction: number, { signed = false } = {}): string {
  const tenths = Math.round(Math.abs(fraction) * 1000);
  const sign = fraction > 0 ? (signed ? '+' : '') : fraction < 0 ? '−' : '';
  if (fraction !== 0 && tenths === 0) return `${sign}<0,1%`;
  const whole = String(Math.floor(tenths / 10)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${whole},${tenths % 10}%`;
}

export type ComparisonBar = {
  /** Parte do investido que continua no valor atual (0 a 100). */
  keptPercent: number;
  /** Rendimento positivo (0 a 100). */
  gainPercent: number;
  /** Parte do investido perdida (0 a 100). */
  lossPercent: number;
};

/** Menor fatia visível na barra quando o valor não é zero. */
const MIN_SEGMENT = 2;

/**
 * Barra "investido x rendimento". Com ganho, a barra inteira é o valor
 * atual (investido + rendimento); com perda, é o investido e a fatia
 * perdida fica separada. null quando não há investido positivo.
 */
export function comparisonBar(investedCents: number, yieldCents: number): ComparisonBar | null {
  if (investedCents <= 0) return null;
  if (yieldCents >= 0) {
    const whole = investedCents + yieldCents;
    let gainPercent = (yieldCents * 100) / whole;
    if (yieldCents > 0)
      gainPercent = Math.min(100 - MIN_SEGMENT, Math.max(MIN_SEGMENT, gainPercent));
    return { keptPercent: 100 - gainPercent, gainPercent, lossPercent: 0 };
  }
  let lossPercent = Math.min(100, (-yieldCents * 100) / investedCents);
  lossPercent = Math.max(MIN_SEGMENT, lossPercent);
  return { keptPercent: 100 - lossPercent, gainPercent: 0, lossPercent };
}
