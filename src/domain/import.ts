import { isValidDateString } from './date';
import type { MovementKind } from './investments';

/**
 * Importação da planilha (Card 10). Tudo aqui é puro: o texto vira linhas,
 * cada linha é validada e comparada com o que já existe no banco, e a tela
 * mostra a pré-visualização antes de qualquer gravação.
 */

export type ImportKind = 'expenses' | 'movements';

/** Ignora maiúsculas, acentos de composição diferente e espaços nas pontas. */
export function foldText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').normalize('NFC').toLocaleLowerCase('pt-BR');
}

/** Para comparar cabeçalhos e tipos: também ignora acentos. */
function foldLoose(value: string): string {
  return foldText(value).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Separa o texto em linhas e colunas. Aceita `;`, `,` e tabulação (o que o
 * Google Sheets e o Excel colocam ao copiar células), com campos entre aspas.
 */
export function parseDelimited(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  // Olha o texto todo: a primeira linha pode ser um título sem separador
  // ("Aportes"). Tabulação vence (é o que o Sheets copia), depois `;`.
  const separator = clean.includes('\t') ? '\t' : clean.includes(';') ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index];
    if (quoted) {
      if (char === '"') {
        if (clean[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (char === separator) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);
  return rows
    .map((cells) => cells.map((cell) => cell.trim()))
    .filter((cells) => cells.some((cell) => cell !== ''));
}

/**
 * Valor em centavos a partir do formato brasileiro: `R$ 1.234,56`, `1234,56`,
 * `1.234`, `12,5`. Sem vírgula, um ponto seguido de exatamente 3 dígitos é
 * milhar (`1.234`); com 1 ou 2 dígitos é decimal (`12.5`, de planilhas em
 * inglês). Negativos voltam com sinal; quem chama decide se aceita.
 */
export function parseMoneyCents(value: string): number | null {
  let text = value.replace(/[\s ]/g, '').replace(/^R\$/i, '');
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.startsWith('-') || text.startsWith('−')) {
    negative = true;
    text = text.slice(1);
  }
  text = text.replace(/^R\$/i, '');
  if (text === '') return null;

  let reais: string;
  let centavos = '';
  if (text.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(text)) return null;
    [reais, centavos] = text.split(',');
    reais = reais.replace(/\./g, '');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    reais = text.replace(/\./g, '');
  } else if (/^\d+(\.\d{1,2})?$/.test(text)) {
    [reais, centavos = ''] = text.split('.');
  } else {
    return null;
  }
  const cents = Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

const MONTH_ABBR: Record<string, number> = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
  // Planilhas em inglês.
  feb: 2,
  apr: 4,
  may: 5,
  aug: 8,
  sep: 9,
  oct: 10,
  dec: 12,
};

function monthFromName(value: string): number | null {
  const key = foldLoose(value).replace(/\.$/, '').slice(0, 3);
  return MONTH_ABBR[key] ?? null;
}

function fullYear(value: string): number {
  const year = Number(value);
  return value.length === 2 ? 2000 + year : year;
}

function buildDate(year: number, month: number, day: number): string | 'invalid' {
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateString(date) ? date : 'invalid';
}

/**
 * Data da planilha para `AAAA-MM-DD`, sem fuso. Aceita `DD/MM/AAAA`,
 * `D/M/AA`, `AAAA-MM-DD`, `7/jun./26` e também só o mês (`jun./25`,
 * `junho/2025`, `06/2025`), que vira o dia 1, como na aba Poupança.
 * Devolve null se a célula estiver vazia e 'invalid' se não for uma data.
 */
export function parseImportDate(value: string): string | null | 'invalid' {
  const text = value.trim();
  if (text === '') return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
  if (br) return buildDate(fullYear(br[3]), Number(br[2]), Number(br[1]));
  const named =
    /^(\d{1,2})[\s/.-]+(?:de\s+)?([a-zA-Zçç]+)\.?[\s/.-]+(?:de\s+)?(\d{2}|\d{4})$/i.exec(text);
  if (named) {
    const month = monthFromName(named[2]);
    return month ? buildDate(fullYear(named[3]), month, Number(named[1])) : 'invalid';
  }
  const monthOnly = /^([a-zA-Zç]+)\.?[\s/.-]*(?:de\s+)?(\d{2}|\d{4})$/i.exec(text);
  if (monthOnly) {
    const month = monthFromName(monthOnly[1]);
    return month ? buildDate(fullYear(monthOnly[2]), month, 1) : 'invalid';
  }
  const numericMonth = /^(\d{1,2})[/.-](\d{4})$/.exec(text);
  if (numericMonth) return buildDate(Number(numericMonth[2]), Number(numericMonth[1]), 1);
  return 'invalid';
}

/** Tipo de movimento escrito na planilha. Vazio = decide pelo sinal do valor. */
export function parseMovementKind(value: string): MovementKind | null | 'invalid' {
  const folded = foldLoose(value);
  if (folded === '') return null;
  if (/^(aporte|aportes|deposito|compra|entrada|a|\+)$/.test(folded)) return 'deposit';
  if (/^(retirada|retiradas|resgate|saque|saida|venda|r|-)$/.test(folded)) return 'withdrawal';
  return 'invalid';
}

function isHeader(value: string, name: string): boolean {
  return foldLoose(value).replace(/[:\s]+$/, '') === name;
}

/** Índice da célula com esse cabeçalho mais próxima à esquerda de `before`. */
function nearestLeft(row: string[], name: string, before: number): number | null {
  for (let index = before - 1; index >= 0; index -= 1) {
    if (isHeader(row[index] ?? '', name)) return index;
  }
  return null;
}

type ExpenseColumns = { date: number; value: number; description: number; category: number };

/**
 * Acha a tabela de gastos. Num CSV simples ela começa na coluna A; numa aba
 * de mês colada inteira ela fica ao lado do resumo, então o cabeçalho
 * "Categoria" é a referência e as outras colunas vêm à esquerda dele
 * (Data · Valor · Descrição · Categoria).
 */
function findExpenseTable(table: string[][]): {
  columns: ExpenseColumns;
  headerRow: number | null;
} {
  for (let rowIndex = 0; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex];
    const category = row.findIndex((value) => isHeader(value, 'categoria'));
    if (category < 0) continue;
    // Num CSV com cabeçalho a ordem pode ser qualquer uma; sem o nome, vale
    // a posição da planilha (à esquerda de "Categoria").
    const anywhere = (name: string) => {
      const index = row.findIndex((value) => isHeader(value, name));
      return index < 0 ? null : index;
    };
    const description =
      nearestLeft(row, 'descricao', category) ?? anywhere('descricao') ?? category - 1;
    const value =
      nearestLeft(row, 'valor', Math.min(description, category)) ??
      anywhere('valor') ??
      description - 1;
    const date =
      nearestLeft(row, 'data', Math.min(value, category)) ?? anywhere('data') ?? value - 1;
    if (date < 0) continue;
    return { columns: { date, value, description, category }, headerRow: rowIndex };
  }
  return { columns: { date: 0, value: 1, description: 2, category: 3 }, headerRow: null };
}

export type PlanImport = {
  incomeCents: number | null;
  budgets: { categoryName: string; plannedCents: number }[];
};

/**
 * Renda e planejado de uma aba de mês: a linha "Renda" e a tabela com
 * "Planejado · Gastos · Diferença", lida até a primeira linha sem nome.
 */
function findPlan(table: string[][]): PlanImport | null {
  let incomeCents: number | null = null;
  for (const row of table) {
    const label = row.findIndex((value) => isHeader(value, 'renda'));
    if (label < 0) continue;
    const valueCell = row.slice(label + 1).find((value) => value !== '');
    const cents = valueCell ? parseMoneyCents(valueCell) : null;
    if (cents !== null && cents >= 0) incomeCents = cents;
    break;
  }

  const budgets: PlanImport['budgets'] = [];
  const headerIndex = table.findIndex(
    (row) =>
      row.some((value) => isHeader(value, 'planejado')) &&
      row.some((value) => isHeader(value, 'gastos')) &&
      row.some((value) => isHeader(value, 'diferenca')),
  );
  if (headerIndex >= 0) {
    const planned = table[headerIndex].findIndex((value) => isHeader(value, 'planejado'));
    for (const row of table.slice(headerIndex + 1)) {
      const name = row
        .slice(0, planned)
        .find((value) => value !== '')
        ?.replace(/\s+/g, ' ');
      if (!name || name.endsWith(':')) break;
      if (isHeader(name, 'totais') || isHeader(name, 'total')) continue;
      const cents = parseMoneyCents(row[planned] ?? '');
      if (cents === null || cents < 0) break;
      budgets.push({ categoryName: name, plannedCents: cents });
    }
  }
  if (incomeCents === null && budgets.length === 0) return null;
  return { incomeCents, budgets };
}

const MOVEMENT_HEADERS: Record<string, 'investment' | 'kind' | 'value' | 'date'> = {
  investimento: 'investment',
  tipo: 'kind',
  movimento: 'kind',
  valor: 'value',
  data: 'date',
  mes: 'date',
};

function findMovementColumns(table: string[][]): {
  columns: Record<'investment' | 'kind' | 'value' | 'date', number>;
  headerRow: number | null;
} {
  const header = table[0] ?? [];
  const found: Partial<Record<'investment' | 'kind' | 'value' | 'date', number>> = {};
  header.forEach((value, index) => {
    const name = MOVEMENT_HEADERS[foldLoose(value)];
    if (name && found[name] === undefined) found[name] = index;
  });
  if (found.investment !== undefined && found.value !== undefined) {
    return {
      columns: {
        investment: found.investment,
        kind: found.kind ?? -1,
        value: found.value,
        date: found.date ?? -1,
      },
      headerRow: 0,
    };
  }
  return { columns: { investment: 0, kind: 1, value: 2, date: 3 }, headerRow: null };
}

function cell(row: string[], index: number): string {
  return index < 0 ? '' : (row[index] ?? '');
}

export type RowStatus = 'new' | 'duplicate' | 'error';

type BaseRow = {
  /** Número da linha no texto colado ou no arquivo. */
  line: number;
  /** Data final; linhas sem data recebem o dia 1 do mês escolhido. */
  date: string | null;
  /** true quando a data veio do mês escolhido, não da planilha. */
  dateFromMonth: boolean;
  valueCents: number;
  errors: string[];
  status: RowStatus;
};

export type ExpenseRow = BaseRow & {
  description: string | null;
  categoryName: string;
};

export type MovementRow = BaseRow & {
  investmentName: string;
  kind: MovementKind;
};

/** Gasto já gravado, para apontar duplicados. */
export type ExistingExpense = {
  date: string;
  valueCents: number;
  categoryName: string;
  description: string | null;
};

export type ExistingMovement = {
  date: string;
  amountCents: number;
  investmentName: string;
  kind: MovementKind;
};

export type MonthTotal = { month: string; count: number; totalCents: number };

export type ImportPreview<Row> = {
  rows: Row[];
  counts: { new: number; duplicate: number; error: number };
  /** Linhas sem data na planilha. */
  missingDates: number;
  /** Mês mais comum entre as linhas com data: sugestão para as sem data. */
  suggestedMonth: string | null;
  /** Categorias ou investimentos que serão criados. */
  toCreate: string[];
  /** Soma das linhas novas por mês, para conferir com a planilha. */
  months: MonthTotal[];
};

export type ExpensePreview = ImportPreview<ExpenseRow> & {
  /** Renda e planejado encontrados numa aba de mês colada inteira. */
  plan: PlanImport | null;
};

function resolveDate(
  raw: string,
  fallbackMonth: string | null,
  errors: string[],
): { date: string | null; fromMonth: boolean; missing: boolean } {
  const parsed = parseImportDate(raw);
  if (parsed === 'invalid') {
    errors.push(`Data inválida: "${raw}"`);
    return { date: null, fromMonth: false, missing: false };
  }
  if (parsed === null) {
    if (!fallbackMonth) {
      errors.push('Sem data: escolha o mês');
      return { date: null, fromMonth: false, missing: true };
    }
    return { date: `${fallbackMonth}-01`, fromMonth: true, missing: true };
  }
  return { date: parsed, fromMonth: false, missing: false };
}

/**
 * Marca como duplicada cada linha que já existe no banco. Conta ocorrências:
 * se o banco tem 1 café de R$ 5 no dia e a planilha tem 2, só o primeiro é
 * duplicado. Assim importar o mesmo texto duas vezes não grava nada de novo,
 * mas dois gastos iguais no mesmo dia continuam possíveis.
 */
function markDuplicates<Row extends BaseRow>(
  rows: Row[],
  existingKeys: string[],
  keyOf: (row: Row) => string,
): void {
  const available = new Map<string, number>();
  for (const key of existingKeys) available.set(key, (available.get(key) ?? 0) + 1);
  for (const row of rows) {
    if (row.status === 'error') continue;
    const key = keyOf(row);
    const left = available.get(key) ?? 0;
    if (left > 0) {
      row.status = 'duplicate';
      available.set(key, left - 1);
    }
  }
}

function mostCommonMonth(rows: BaseRow[]): string | null {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.date || row.dateFromMonth) continue;
    const month = row.date.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [month, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) best = month;
  }
  return best;
}

function summarize<Row extends BaseRow>(
  rows: Row[],
  toCreate: string[],
  missingDates: number,
): ImportPreview<Row> {
  const counts = { new: 0, duplicate: 0, error: 0 };
  const months = new Map<string, MonthTotal>();
  for (const row of rows) {
    counts[row.status] += 1;
    if (row.status !== 'new' || !row.date) continue;
    const month = row.date.slice(0, 7);
    const total = months.get(month) ?? { month, count: 0, totalCents: 0 };
    total.count += 1;
    total.totalCents += row.valueCents;
    months.set(month, total);
  }
  return {
    rows,
    counts,
    missingDates,
    suggestedMonth: mostCommonMonth(rows),
    toCreate,
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

function expenseKey(row: {
  date: string | null;
  valueCents: number;
  categoryName: string;
  description: string | null;
}): string {
  return [
    row.date,
    row.valueCents,
    foldText(row.categoryName),
    foldText(row.description ?? ''),
  ].join('|');
}

function movementKey(
  row: { date: string | null; investmentName: string; kind: MovementKind },
  cents: number,
): string {
  return [row.date, cents, foldText(row.investmentName), row.kind].join('|');
}

/** Resolve nomes sem diferenciar maiúsculas, guardando os que serão criados. */
class NameResolver {
  private readonly known: Map<string, string>;
  private readonly created = new Map<string, string>();
  private readonly used = new Set<string>();

  constructor(names: readonly string[]) {
    this.known = new Map(names.map((name) => [foldText(name), name]));
  }

  resolve(raw: string): string {
    const key = foldText(raw);
    const name = this.known.get(key) ?? this.created.get(key);
    if (name) return name;
    this.created.set(key, raw.trim().replace(/\s+/g, ' '));
    return this.created.get(key) as string;
  }

  /** Só é criado o que alguma linha válida usa. */
  markUsed(name: string): void {
    this.used.add(foldText(name));
  }

  toCreate(): string[] {
    return [...this.created.entries()]
      .filter(([key]) => this.used.has(key))
      .map(([, name]) => name);
  }
}

/**
 * Pré-visualização de gastos: `data;valor;descricao;categoria`, com ou sem
 * cabeçalho, ou uma aba de mês da planilha colada inteira.
 */
export function previewExpenses(
  text: string,
  options: {
    categories: readonly string[];
    existing: readonly ExistingExpense[];
    /** Mês (AAAA-MM) usado nas linhas sem data e no planejado. */
    fallbackMonth: string | null;
  },
): ExpensePreview {
  const table = parseDelimited(text);
  const { columns, headerRow } = findExpenseTable(table);
  const plan = headerRow === null ? null : findPlan(table);
  const names = new NameResolver(options.categories);
  let missingDates = 0;
  const rows: ExpenseRow[] = [];

  table.forEach((cells, index) => {
    if (headerRow !== null && index <= headerRow) return;
    const rawDate = cell(cells, columns.date);
    const rawValue = cell(cells, columns.value);
    const rawDescription = cell(cells, columns.description);
    const rawCategory = cell(cells, columns.category);
    if (!rawDate && !rawValue && !rawDescription && !rawCategory) return;

    const errors: string[] = [];
    const date = resolveDate(rawDate, options.fallbackMonth, errors);
    if (date.missing) missingDates += 1;

    const cents = parseMoneyCents(rawValue);
    if (cents === null) errors.push(rawValue ? `Valor inválido: "${rawValue}"` : 'Sem valor');
    else if (cents <= 0) errors.push('O valor precisa ser maior que zero');

    let categoryName = rawCategory;
    if (!rawCategory) errors.push('Sem categoria');
    else categoryName = names.resolve(rawCategory);

    if (errors.length === 0) names.markUsed(categoryName);
    rows.push({
      line: index + 1,
      date: date.date,
      dateFromMonth: date.fromMonth,
      valueCents: cents ?? 0,
      description: rawDescription.replace(/\s+/g, ' ') || null,
      categoryName,
      errors,
      status: errors.length > 0 ? 'error' : 'new',
    });
  });

  let resolvedPlan: PlanImport | null = null;
  if (plan) {
    resolvedPlan = {
      incomeCents: plan.incomeCents,
      budgets: plan.budgets.map((budget) => {
        const categoryName = names.resolve(budget.categoryName);
        if (budget.plannedCents > 0) names.markUsed(categoryName);
        return { categoryName, plannedCents: budget.plannedCents };
      }),
    };
  }

  markDuplicates(
    rows,
    options.existing.map((item) => expenseKey(item)),
    (row) => expenseKey(row),
  );
  return { ...summarize(rows, names.toCreate(), missingDates), plan: resolvedPlan };
}

/**
 * Pré-visualização de movimentos. Dois formatos:
 * - `investimento;tipo;valor;data` (com ou sem cabeçalho);
 * - com `target`, só `valor` e `data/mês` (as colunas da aba Poupança): o
 *   investimento e o tipo vêm da tela, e linhas sem valor são cabeçalhos.
 */
export function previewMovements(
  text: string,
  options: {
    investments: readonly string[];
    existing: readonly ExistingMovement[];
    fallbackMonth: string | null;
    target?: { investmentName: string; kind: MovementKind } | null;
  },
): ImportPreview<MovementRow> {
  const table = parseDelimited(text);
  const names = new NameResolver(options.investments);
  let missingDates = 0;
  const rows: MovementRow[] = [];
  const target = options.target ?? null;
  const fixed = target ? null : findMovementColumns(table);

  table.forEach((cells, index) => {
    if (fixed?.headerRow === index) return;
    const errors: string[] = [];
    let rawValue: string;
    let rawDate: string;
    let rawKind = '';
    let rawName: string;

    if (target) {
      const filled = cells.filter((value) => value !== '');
      const valueIndex = filled.findIndex((value) => parseMoneyCents(value) !== null);
      // Cabeçalhos ("Aportes", "Valor") e totais ("Total investido:") não são movimentos.
      if (valueIndex < 0 || filled.some((value) => value.endsWith(':'))) return;
      rawValue = filled[valueIndex];
      rawDate =
        filled.find(
          (value, position) => position !== valueIndex && parseImportDate(value) !== 'invalid',
        ) ?? '';
      if (!rawDate) {
        const other = filled.find((_, position) => position !== valueIndex);
        if (other) rawDate = other;
      }
      rawName = target.investmentName;
    } else {
      const columns = (fixed as NonNullable<typeof fixed>).columns;
      rawName = cell(cells, columns.investment);
      rawKind = cell(cells, columns.kind);
      rawValue = cell(cells, columns.value);
      rawDate = cell(cells, columns.date);
    }

    const date = resolveDate(rawDate, options.fallbackMonth, errors);
    if (date.missing) missingDates += 1;

    const signed = parseMoneyCents(rawValue);
    let kind = target ? target.kind : parseMovementKind(rawKind);
    if (signed === null) errors.push(rawValue ? `Valor inválido: "${rawValue}"` : 'Sem valor');
    else if (signed === 0) errors.push('O valor precisa ser maior que zero');
    if (kind === 'invalid') {
      errors.push(`Tipo inválido: "${rawKind}" (use aporte ou retirada)`);
    } else if (kind === null) {
      // Sem tipo, o sinal decide: positivo é aporte, negativo é retirada.
      kind = signed !== null && signed < 0 ? 'withdrawal' : 'deposit';
    } else if (signed !== null && signed < 0) {
      errors.push('Use valor positivo junto com o tipo');
    }

    let investmentName = rawName;
    if (!rawName) errors.push('Sem investimento');
    else investmentName = names.resolve(rawName);
    if (errors.length === 0) names.markUsed(investmentName);

    rows.push({
      line: index + 1,
      date: date.date,
      dateFromMonth: date.fromMonth,
      valueCents: Math.abs(signed ?? 0),
      investmentName,
      kind: kind === 'invalid' ? 'deposit' : kind,
      errors,
      status: errors.length > 0 ? 'error' : 'new',
    });
  });

  markDuplicates(
    rows,
    options.existing.map((item) => movementKey(item, item.amountCents)),
    (row) => movementKey(row, row.valueCents),
  );
  return summarize(rows, names.toCreate(), missingDates);
}
