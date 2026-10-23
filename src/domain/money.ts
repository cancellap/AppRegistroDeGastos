/** Converte uma entrada monetária brasileira em centavos, sem usar ponto flutuante. */
export function parseCents(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [reais, centavos = ''] = normalized.split('.');
  const cents = Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Valores de gasto precisam ser maiores que zero antes da persistência. */
export function isPositiveCents(value: number | null): value is number {
  return value !== null && value > 0;
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

/** Valor editável, sem símbolo de moeda, mantendo a entrada brasileira. */
export function formatCentsForInput(cents: number): string {
  const reais = Math.floor(cents / 100);
  const centavos = String(cents % 100).padStart(2, '0');
  return `${reais},${centavos}`;
}
