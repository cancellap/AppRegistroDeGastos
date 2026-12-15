export const MIN_INSTALLMENTS = 2;
export const MAX_INSTALLMENTS = 99;

function assertPlan(totalCents: number, count: number): void {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    throw new TypeError('O total deve ser um inteiro positivo em centavos.');
  }
  if (!Number.isInteger(count) || count < MIN_INSTALLMENTS || count > MAX_INSTALLMENTS) {
    throw new TypeError(
      `O número de parcelas deve ser de ${MIN_INSTALLMENTS} a ${MAX_INSTALLMENTS}.`,
    );
  }
  if (totalCents < count) {
    throw new TypeError('Cada parcela precisa ter pelo menos R$ 0,01.');
  }
}

/**
 * Divide o total em parcelas iguais, em centavos inteiros. A última parcela
 * absorve a diferença: R$ 100,00 em 3x vira 33,33, 33,33 e 33,34.
 */
export function splitInstallments(totalCents: number, count: number): number[] {
  assertPlan(totalCents, count);
  const base = Math.floor(totalCents / count);
  const values = Array.from({ length: count }, () => base);
  values[count - 1] = totalCents - base * (count - 1);
  return values;
}

/** "Geladeira 2/10"; sem descrição, "Parcela 2/10". */
export function installmentLabel(
  description: string | null,
  number: number,
  count: number,
): string {
  const base = description?.trim() || 'Parcela';
  return `${base} ${number}/${count}`;
}

/** Texto da prévia antes de salvar, ex.: "3x, a primeira de R$ 33,33". */
export function installmentPreview(
  totalCents: number,
  count: number,
  firstNumber: number,
  format: (cents: number) => string,
): string {
  const values = splitInstallments(totalCents, count);
  const first = values[firstNumber - 1];
  const last = values[count - 1];
  const lead =
    firstNumber === 1
      ? `${count}x, a primeira de ${format(first)}`
      : `${count}x de ${format(first)}, lançando da ${firstNumber}ª à ${count}ª`;
  return last === first ? lead : `${lead} (a última de ${format(last)})`;
}
