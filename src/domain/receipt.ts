import { isValidDateString, shiftDateString } from './date';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from './installments';

/**
 * Leitura de notinha (Card 14): interpreta o texto que o leitor do celular (ML Kit)
 * devolveu e acha valor total, data e parcelamento. Sem IA: só regras.
 *
 * Funciona com NFC-e, comprovante de maquininha (Stone, Getnet, Rede...) e tickets
 * simples, como o de lavanderia. Tudo aqui é puro e testado em
 * __tests__/receipt.test.ts com textos de notinhas reais, anonimizados.
 */

/** Uma linha lida, com a posição dela na foto (em pixels). */
export type ReceiptLine = {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ReceiptReading = {
  /** Valor total em centavos; null quando não achou. */
  amountCents: number | null;
  /** high = veio de um rótulo como "Valor a pagar"; low = palpite pelo maior valor. */
  amountConfidence: 'high' | 'low' | null;
  /** Data da compra (AAAA-MM-DD); null quando não achou uma data confiável. */
  date: string | null;
  /** Parcelas da maquininha ("3X SEM JUROS"); null quando é à vista. */
  installments: number | null;
  /** A notinha diz que o total é R$ 0,00 (ex.: relavagem): não há o que lançar. */
  zeroTotal: boolean;
};

/** Data mais antiga aceita, em dias antes de hoje: mais que isso é provável leitura errada. */
export const RECEIPT_MAX_AGE_DAYS = 60;

/** Maiúsculas, sem acento, espaços simples: "Crédito  atual" → "CREDITO ATUAL". */
export function normalizeReceiptText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

const DIGIT_LOOKALIKES: Record<string, string> = { O: '0', o: '0', I: '1', l: '1', S: '5' };

/**
 * Corrige trocas comuns de leitura só dentro de valores ("32,9O" → "32,90") e junta
 * vírgula separada por espaço ("32, 90" → "32,90"). Fora de valores, nada muda.
 */
function fixMoneyTokens(text: string): string {
  const joined = text.replace(/(\d)\s*([.,])\s+(\d{2})(?!\d)/g, '$1$2$3');
  return joined.replace(/[0-9OolIS][0-9OolIS.,]*[.,][0-9OolIS]{2}(?![0-9A-Za-z])/g, (token) => {
    const digits = token.replace(/[^0-9]/g, '').length;
    // Pelo menos 2 dígitos de verdade: evita transformar palavras ("SOLO,IS") em número.
    if (digits < 2) return token;
    return token.replace(/[OolIS]/g, (char) => DIGIT_LOOKALIKES[char]);
  });
}

/**
 * Todos os valores em dinheiro de uma linha, em centavos, na ordem em que aparecem.
 * Aceita "1.234,56", "32,90", "12.32" e "R$ 50,00". Ignora datas ("14.12.26"),
 * versões ("7.10.6.0") e números colados em outros ("12.741/2012").
 */
export function findMoneyValues(text: string): number[] {
  const fixed = fixMoneyTokens(text);
  const values: number[] = [];
  const pattern = /(\d{1,3}(?:\.\d{3})+|\d+)[.,](\d{2})(?![\d])(?![.,/:]\d)/g;
  for (let match = pattern.exec(fixed); match; match = pattern.exec(fixed)) {
    const before = fixed[match.index - 1];
    if (before !== undefined && /[\d.,/:]/.test(before)) continue;
    const reais = Number(match[1].replace(/\./g, ''));
    const cents = reais * 100 + Number(match[2]);
    if (Number.isSafeInteger(cents)) values.push(cents);
  }
  return values;
}

/** Linhas de valores que nunca são o total da compra. */
const EXCLUDED =
  /\b(QTD|QTDE|TRIBUTO|TRIBUTOS|DESCONTO|DESC\.|TROCO|RECEBIDO|DINHEIRO|SALDO|CREDITO ATUAL|ACRESCIMO|JUROS DE|LEI FEDERAL|ITENS|PECAS)\b|^\(-\)/;

/** Rótulos do total, do mais confiável para o menos. */
const TOTAL_LABELS: RegExp[] = [
  /\bVALOR A PAGAR\b|\bTOTAL A PAGAR\b|\bVALOR TOTAL\b|^\(=\) ?TOTAL\b/,
  /\bTOTAL R\$|^TOTAL\b|\bVALOR PAGO\b/,
  // Comprovante de maquininha: "CREDITO  R$ 32,90", "COMPROV: 123 VALOR: 12,32".
  /^(CREDITO|DEBITO|VOUCHER|PIX)\b|\bVALOR ?:/,
  /\bSUBTOTAL\b/,
];

type Row = { lines: ReceiptLine[]; text: string; normalized: string; center: number };

function lineHeight(line: ReceiptLine): number {
  return Math.max(1, line.bottom - line.top);
}

function median(values: number[]): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Ordena de cima para baixo e junta numa "linha da notinha" o que está na mesma altura. */
function buildRows(lines: ReceiptLine[]): { rows: Row[]; height: number } {
  const height = median(lines.map(lineHeight));
  const sorted = [...lines]
    .filter((line) => line.text.trim())
    .sort((a, b) => a.top + a.bottom - (b.top + b.bottom));
  const rows: Row[] = [];
  for (const line of sorted) {
    const center = (line.top + line.bottom) / 2;
    const row = rows[rows.length - 1];
    if (row && Math.abs(center - row.center) <= height * 0.5) {
      row.lines.push(line);
    } else {
      rows.push({ lines: [line], text: '', normalized: '', center });
    }
  }
  for (const row of rows) {
    row.lines.sort((a, b) => a.left - b.left);
    row.text = row.lines.map((line) => line.text).join(' ');
    row.normalized = normalizeReceiptText(row.text);
  }
  return { rows, height };
}

/**
 * true quando a maior parte do texto está "em pé" (linhas mais altas que largas):
 * a foto foi tirada deitada e vale girar antes de ler de novo.
 */
export function looksRotated(lines: ReceiptLine[]): boolean {
  const long = lines.filter((line) => line.text.replace(/\s/g, '').length >= 4);
  if (long.length === 0) return false;
  const standing = long.filter((line) => line.bottom - line.top > (line.right - line.left) * 1.5);
  return standing.length > long.length / 2;
}

type Candidate = { cents: number; priority: number };

function amountCandidates(rows: Row[], height: number): Candidate[] {
  const candidates: Candidate[] = [];
  rows.forEach((row, index) => {
    // Rótulo e valor podem estar em linhas lidas separadas: olha cada pedaço da linha.
    for (const line of row.lines) {
      const normalized = normalizeReceiptText(line.text);
      if (EXCLUDED.test(normalized)) continue;
      const priority = TOTAL_LABELS.findIndex((label) => label.test(normalized));
      if (priority < 0) continue;
      const afterLabel = rowValuesRightOf(row, line);
      if (afterLabel.length > 0) {
        candidates.push({ cents: afterLabel[afterLabel.length - 1], priority });
        continue;
      }
      // Valor desalinhado meia linha acima ou abaixo (NFC-e do Bramil).
      const near = nearbyValue(rows, index, line, height);
      if (near !== null) candidates.push({ cents: near, priority });
    }
  });
  return candidates;
}

/** Valores na mesma linha, do rótulo para a direita (incluindo o próprio pedaço do rótulo). */
function rowValuesRightOf(row: Row, label: ReceiptLine): number[] {
  return row.lines
    .filter((line) => line === label || line.left >= label.left)
    .filter((line) => line === label || !EXCLUDED.test(normalizeReceiptText(line.text)))
    .flatMap((line) => findMoneyValues(line.text));
}

function nearbyValue(rows: Row[], index: number, label: ReceiptLine, height: number) {
  const labelCenter = (label.top + label.bottom) / 2;
  let best: { cents: number; distance: number } | null = null;
  for (const neighbor of [rows[index - 1], rows[index + 1]]) {
    if (!neighbor) continue;
    const distance = Math.abs(neighbor.center - labelCenter);
    if (distance > height * 1.2) continue;
    for (const line of neighbor.lines) {
      if (line.left <= label.right) continue;
      const normalized = normalizeReceiptText(line.text);
      // Só um número sozinho ("12.32"); outro rótulo com valor é de outra coisa.
      if (/[A-Z]{3}/.test(normalized.replace(/R\$/g, ''))) continue;
      const values = findMoneyValues(line.text);
      if (values.length === 1 && (!best || distance < best.distance)) {
        best = { cents: values[0], distance };
      }
    }
  }
  return best?.cents ?? null;
}

function pickAmount(
  rows: Row[],
  height: number,
): Pick<ReceiptReading, 'amountCents' | 'amountConfidence'> {
  const candidates = amountCandidates(rows, height);
  if (candidates.length > 0) {
    const best = Math.min(...candidates.map((candidate) => candidate.priority));
    const top = candidates.filter((candidate) => candidate.priority === best);
    // Mesmo valor repetido (NFC-e + comprovante do cartão) vence; empate: o primeiro.
    const count = (cents: number) => candidates.filter((item) => item.cents === cents).length;
    const chosen = top.reduce((winner, item) =>
      count(item.cents) > count(winner.cents) ? item : winner,
    );
    return { amountCents: chosen.cents, amountConfidence: 'high' };
  }
  // Sem rótulo: o maior valor da notinha que não seja troco, desconto, parcela...
  const loose = rows
    .filter((row) => !EXCLUDED.test(row.normalized))
    .flatMap((row) => findMoneyValues(row.text))
    .filter((cents) => cents > 0);
  if (loose.length === 0) return { amountCents: null, amountConfidence: null };
  return { amountCents: Math.max(...loose), amountConfidence: 'low' };
}

const INSTALLMENT_PATTERNS = [
  /\b(\d{1,2}) ?X (SEM|COM) JUROS\b/,
  /\b(\d{1,2}) ?X DE R?\$?/,
  /\bPARCELADO(?: LOJA| EMISSOR| ADM)? (?:EM )?(\d{1,2}) ?X?\b/,
];

function pickInstallments(rows: Row[]): number | null {
  for (const row of rows) {
    for (const pattern of INSTALLMENT_PATTERNS) {
      const match = pattern.exec(row.normalized);
      if (!match) continue;
      const count = Number(match[1]);
      if (count >= MIN_INSTALLMENTS && count <= MAX_INSTALLMENTS) return count;
    }
  }
  return null;
}

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

/** Datas não ligadas à compra: a previsão de entrega da lavanderia, vencimento... */
const NOT_PURCHASE_DATE = /\b(PREVISAO|ENTREGA|VENCIMENTO|VENC|VALIDADE|VALIDO ATE|RETIRADA)\b/;
const EMISSION = /\b(EMISSAO|EMITIDO|EMITIDA)\b/;

function toDate(day: number, month: number, year: number): string | null {
  const fullYear = year < 100 ? 2000 + year : year;
  const date = `${fullYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateString(date) ? date : null;
}

/** Datas de uma linha já normalizada: "14/12/26", "14.12.26", "11/11/2026", "9 DE DEZ. DE 2026". */
export function findDates(normalized: string): string[] {
  const dates: string[] = [];
  const numeric = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d])/g;
  for (let match = numeric.exec(normalized); match; match = numeric.exec(normalized)) {
    if (match.index > 0 && /\d/.test(normalized[match.index - 1])) continue;
    const date = toDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (date) dates.push(date);
  }
  const written = /\b(\d{1,2}) DE ([A-Z]{3})[A-Z]*\.? DE (\d{4})\b/g;
  for (let match = written.exec(normalized); match; match = written.exec(normalized)) {
    const month = MONTHS.indexOf(match[2]) + 1;
    const date = month > 0 ? toDate(Number(match[1]), month, Number(match[3])) : null;
    if (date) dates.push(date);
  }
  return dates;
}

function pickDate(rows: Row[], today: string): string | null {
  const oldest = shiftDateString(today, -RECEIPT_MAX_AGE_DAYS);
  const plausible = (date: string) => date <= today && date >= oldest;
  const datesOf = (row: Row | undefined) =>
    row && !NOT_PURCHASE_DATE.test(row.normalized)
      ? findDates(row.normalized).filter(plausible)
      : [];
  // 1º: "Emissão: ..." ou "Emitido em:" com a data na linha seguinte.
  for (let index = 0; index < rows.length; index += 1) {
    if (!EMISSION.test(rows[index].normalized)) continue;
    const found = [...datesOf(rows[index]), ...datesOf(rows[index + 1])];
    if (found.length > 0) return found[0];
  }
  // 2º: a primeira data plausível, de cima para baixo.
  for (const row of rows) {
    const found = datesOf(row);
    if (found.length > 0) return found[0];
  }
  return null;
}

/** Interpreta a notinha. `today` é a data local de hoje (AAAA-MM-DD). */
export function parseReceipt(lines: ReceiptLine[], today: string): ReceiptReading {
  const { rows, height } = buildRows(lines);
  const amount = pickAmount(rows, height);
  return {
    ...amount,
    amountCents: amount.amountCents === 0 ? null : amount.amountCents,
    amountConfidence: amount.amountCents === 0 ? null : amount.amountConfidence,
    zeroTotal: amount.amountCents === 0 && amount.amountConfidence === 'high',
    date: pickDate(rows, today),
    installments: pickInstallments(rows),
  };
}

/** Quanto uma leitura achou: usado para escolher entre a foto normal e a girada. */
export function readingScore(reading: ReceiptReading): number {
  return (
    (reading.amountConfidence === 'high' ? 4 : reading.amountConfidence === 'low' ? 2 : 0) +
    (reading.zeroTotal ? 4 : 0) +
    (reading.date ? 1 : 0)
  );
}
