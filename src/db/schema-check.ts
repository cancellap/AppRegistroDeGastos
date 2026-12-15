import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Colunas que cada tabela precisa ter depois de todas as migrações. Um teste
 * (database-schema-check.test.ts) garante que esta lista bate com o que as
 * migrações criam num banco novo: ao criar uma migração, atualize aqui.
 */
export const EXPECTED_SCHEMA: Readonly<Record<string, readonly string[]>> = {
  app_settings: ['key', 'value'],
  categories: [
    'id',
    'name',
    'archived_at',
    'icon',
    'color',
    'category_order',
    'parent_id',
    'is_savings',
  ],
  debts: [
    'id',
    'kind',
    'person',
    'description',
    'amount_cents',
    'date',
    'settled_at',
    'created_at',
  ],
  installment_plans: [
    'id',
    'description',
    'total_cents',
    'installments',
    'first_number',
    'category_id',
    'day',
    'start_month',
    'status',
    'created_at',
  ],
  investment_movements: [
    'id',
    'investment_id',
    'kind',
    'amount_cents',
    'date',
    'note',
    'created_at',
  ],
  investment_valuations: ['id', 'investment_id', 'value_cents', 'date', 'created_at'],
  investments: ['id', 'name', 'archived_at', 'created_at'],
  monthly_budgets: ['month', 'category_id', 'planned_cents'],
  months: ['month', 'income_cents'],
  recurring_expenses: [
    'id',
    'description',
    'value_cents',
    'category_id',
    'day',
    'start_month',
    'status',
    'created_at',
  ],
  recurring_occurrences: ['recurrence_id', 'month'],
  schema_migrations: ['name', 'applied_at'],
  transactions: [
    'id',
    'value_cents',
    'date',
    'category_id',
    'created_at',
    'description',
    'recurrence_id',
    'installment_id',
    'installment_number',
  ],
};

type ColumnInfo = { name: string; notnull: number; dflt_value: string | null; pk: number };

/**
 * Confere se o banco deste aparelho tem o formato que o app espera. As
 * migrações usam `CREATE TABLE IF NOT EXISTS`: se uma tabela com o mesmo nome
 * já existia (de um protótipo antigo, por exemplo), ela fica como estava e o
 * erro só apareceria ao salvar. Aqui ele aparece logo ao abrir.
 *
 * Devolve uma lista de problemas em português; vazia quando está tudo certo.
 * Colunas a mais só são problema se forem obrigatórias e sem valor padrão,
 * porque aí o app não consegue inserir linhas.
 */
export async function checkDatabaseSchema(db: SQLiteDatabase): Promise<string[]> {
  const problems: string[] = [];
  for (const [table, expected] of Object.entries(EXPECTED_SCHEMA)) {
    const columns = await db.getAllAsync<ColumnInfo>(`PRAGMA table_info(${table})`);
    if (columns.length === 0) {
      problems.push(`A tabela ${table} não existe.`);
      continue;
    }
    const names = new Set(columns.map((column) => column.name));
    const missing = expected.filter((name) => !names.has(name));
    if (missing.length > 0) {
      problems.push(`A tabela ${table} está sem as colunas: ${missing.join(', ')}.`);
    }
    const blocking = columns.filter(
      (column) =>
        !expected.includes(column.name) &&
        column.notnull === 1 &&
        column.dflt_value === null &&
        column.pk === 0,
    );
    if (blocking.length > 0) {
      problems.push(
        `A tabela ${table} tem colunas obrigatórias que o app não conhece: ${blocking.map((column) => column.name).join(', ')}.`,
      );
    }
  }
  return problems;
}
