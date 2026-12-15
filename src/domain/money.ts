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

/** Maior quantidade de dígitos aceita no campo de valor (até R$ 9.999.999.999,99). */
export const MONEY_INPUT_MAX_DIGITS = 12;

/** Texto exibido no campo de valor, como num app de banco: "R$ 1.234,56". Vazio quando não há valor. */
export function formatMoneyInputDisplay(value: string): string {
  const cents = parseCents(value);
  return cents === null || value.trim() === '' ? '' : formatCents(cents).replace(/ /g, ' ');
}

/**
 * Máscara de centavos: os dígitos entram pela direita (5 → 0,05; 50 → 0,50; 500 → 5,00)
 * e apagar remove o último dígito, onde quer que esteja o cursor. Recebe o valor atual
 * (no formato "1234,56") e o texto que o campo acabou de produzir, e devolve o novo
 * valor no mesmo formato ("" quando zerado). Vírgula, ponto, sinal e letras são
 * ignorados; acima do limite de dígitos, o valor atual é mantido.
 */
export function applyMoneyInput(currentValue: string, nextText: string): string {
  const previous = formatMoneyInputDisplay(currentValue);
  const currentDigits = String(parseCents(currentValue) ?? 0).replace(/^0+/, '');

  // Compara com o texto exibido antes para saber o que entrou e o que saiu.
  let prefix = 0;
  while (
    prefix < previous.length &&
    prefix < nextText.length &&
    previous[prefix] === nextText[prefix]
  )
    prefix += 1;
  let suffix = 0;
  while (
    suffix < previous.length - prefix &&
    suffix < nextText.length - prefix &&
    previous[previous.length - 1 - suffix] === nextText[nextText.length - 1 - suffix]
  )
    suffix += 1;
  const removed = previous.slice(prefix, previous.length - suffix);
  const inserted = nextText.slice(prefix, nextText.length - suffix).replace(/\D/g, '');

  let digits: string;
  if (removed === '') {
    // Digitou (ou colou): os novos dígitos entram pela direita.
    digits = currentDigits + inserted;
  } else if (inserted === '' && nextText.length < previous.length && !removed.includes('R$')) {
    // Apagou: sai o último dígito (ou tantos quantos foram apagados).
    const count = Math.max(1, removed.replace(/\D/g, '').length);
    digits = currentDigits.slice(0, Math.max(0, currentDigits.length - count));
  } else {
    // Trocou o texto todo (ou uma seleção, ou o "R$" sumiu): vale o que ficou no campo.
    digits = nextText.replace(/\D/g, '');
  }
  digits = digits.replace(/^0+/, '');
  if (digits.length > MONEY_INPUT_MAX_DIGITS) return currentValue;
  if (digits === '') return '';
  return formatCentsForInput(Number(digits));
}
