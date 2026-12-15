/** Tipo de pendência: 'owe' = eu devo; 'owed' = me devem. */
export type DebtKind = 'owe' | 'owed';

type DebtLike = { kind: DebtKind; amountCents: number; settledAt: string | null };

export type DebtTotals = {
  /** Soma do que eu devo, em aberto. */
  oweCents: number;
  /** Soma do que me devem, em aberto. */
  owedCents: number;
  /** A receber menos a pagar (positivo: mais a receber). */
  balanceCents: number;
  openCount: number;
};

/** Totais em aberto por tipo. Itens quitados não entram. */
export function debtTotals(debts: readonly DebtLike[]): DebtTotals {
  let oweCents = 0;
  let owedCents = 0;
  let openCount = 0;
  for (const debt of debts) {
    if (debt.settledAt) continue;
    openCount += 1;
    if (debt.kind === 'owe') oweCents += debt.amountCents;
    else owedCents += debt.amountCents;
  }
  return { oweCents, owedCents, balanceCents: owedCents - oweCents, openCount };
}

export type PersonGroup<T extends DebtLike & { person: string }> = {
  person: string;
  items: T[];
  /** Saldo com a pessoa: me deve menos devo a ela (em aberto). */
  balanceCents: number;
};

/** Normaliza o nome para agrupar "Ana", "ana " e "ANA" juntos. */
export function personKey(person: string): string {
  return person.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

/**
 * Agrupa por pessoa, mantendo a ordem de entrada dos itens e ordenando as
 * pessoas pelo maior valor absoluto em aberto.
 */
export function groupByPerson<T extends DebtLike & { person: string }>(
  debts: readonly T[],
): PersonGroup<T>[] {
  const groups = new Map<string, PersonGroup<T>>();
  for (const debt of debts) {
    const key = personKey(debt.person);
    let group = groups.get(key);
    if (!group) {
      group = { person: debt.person.trim(), items: [], balanceCents: 0 };
      groups.set(key, group);
    }
    group.items.push(debt);
    if (!debt.settledAt)
      group.balanceCents += debt.kind === 'owed' ? debt.amountCents : -debt.amountCents;
  }
  return [...groups.values()].sort(
    (a, b) =>
      Math.abs(b.balanceCents) - Math.abs(a.balanceCents) ||
      a.person.localeCompare(b.person, 'pt-BR'),
  );
}
