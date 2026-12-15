import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_CATEGORY_APPEARANCE } from '../constants/category-appearance';
import {
  foldText,
  type ExistingExpense,
  type ExistingMovement,
  type ExpenseRow,
  type MovementRow,
  type PlanImport,
} from '../domain/import';
import type { MovementKind } from '../domain/investments';
import { runInTransaction } from './transaction';

/**
 * Gravação da importação (Card 10). A pré-visualização é pura
 * (src/domain/import.ts); aqui só se lê o que ela precisa e se grava, tudo
 * numa transação: ou entra a planilha inteira, ou nada.
 */

export type ExpenseImportContext = {
  /** Todas as categorias, inclusive arquivadas, para não duplicar nomes. */
  categories: string[];
  existing: ExistingExpense[];
};

export async function getExpenseImportContext(db: SQLiteDatabase): Promise<ExpenseImportContext> {
  const categories = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM categories ORDER BY category_order, id',
  );
  const existing = await db.getAllAsync<ExistingExpense>(
    `SELECT t.date, t.value_cents AS valueCents, c.name AS categoryName, t.description
       FROM transactions t
       JOIN categories c ON c.id = t.category_id`,
  );
  return { categories: categories.map((row) => row.name), existing };
}

export type MovementImportContext = {
  investments: string[];
  existing: ExistingMovement[];
};

export async function getMovementImportContext(db: SQLiteDatabase): Promise<MovementImportContext> {
  const investments = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM investments ORDER BY archived_at IS NOT NULL, name',
  );
  const existing = await db.getAllAsync<{
    date: string;
    amountCents: number;
    investmentName: string;
    kind: MovementKind;
  }>(
    `SELECT m.date, m.amount_cents AS amountCents, i.name AS investmentName, m.kind
       FROM investment_movements m
       JOIN investments i ON i.id = m.investment_id`,
  );
  return { investments: investments.map((row) => row.name), existing };
}

/** Linhas que serão gravadas: as novas e, se pedido, as duplicadas. */
export function rowsToImport<Row extends { status: string }>(
  rows: readonly Row[],
  includeDuplicates: boolean,
): Row[] {
  return rows.filter(
    (row) => row.status === 'new' || (includeDuplicates && row.status === 'duplicate'),
  );
}

async function idsByName(
  db: SQLiteDatabase,
  table: 'categories' | 'investments',
): Promise<Map<string, number>> {
  const rows = await db.getAllAsync<{ id: number; name: string }>(
    `SELECT id, name FROM ${table} ORDER BY id`,
  );
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = foldText(row.name);
    if (!map.has(key)) map.set(key, row.id);
  }
  return map;
}

async function lastId(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ id: number }>('SELECT last_insert_rowid() AS id');
  return Number(row?.id);
}

export type ExpenseImportResult = {
  imported: number;
  createdCategories: number;
  planMonth: string | null;
};

export async function importExpenses(
  db: SQLiteDatabase,
  rows: readonly ExpenseRow[],
  options: { plan?: PlanImport | null; planMonth?: string | null } = {},
): Promise<ExpenseImportResult> {
  for (const row of rows) {
    if (row.status === 'error' || !row.date || row.valueCents <= 0) {
      throw new TypeError(`A linha ${row.line} tem erro e não pode ser importada.`);
    }
  }
  const plan = options.plan && options.planMonth ? options.plan : null;
  const result: ExpenseImportResult = {
    imported: 0,
    createdCategories: 0,
    planMonth: plan ? (options.planMonth ?? null) : null,
  };

  await runInTransaction(db, async () => {
    const ids = await idsByName(db, 'categories');
    async function categoryId(name: string): Promise<number> {
      const key = foldText(name);
      const found = ids.get(key);
      if (found !== undefined) return found;
      await db.runAsync(
        `INSERT INTO categories (name, icon, color, category_order)
         VALUES (?, ?, ?, COALESCE((SELECT MAX(category_order) + 1 FROM categories), 1))`,
        name.trim().replace(/\s+/g, ' '),
        DEFAULT_CATEGORY_APPEARANCE.icon,
        DEFAULT_CATEGORY_APPEARANCE.color,
      );
      const id = await lastId(db);
      ids.set(key, id);
      result.createdCategories += 1;
      return id;
    }

    for (const row of rows) {
      await db.runAsync(
        'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
        row.valueCents,
        await categoryId(row.categoryName),
        row.date,
        row.description?.trim() || null,
      );
      result.imported += 1;
    }

    if (plan && options.planMonth) {
      // O mês fica exatamente como na aba: renda e planejados da planilha,
      // sem herdar do mês anterior.
      await db.runAsync('INSERT OR IGNORE INTO months (month) VALUES (?)', options.planMonth);
      if (plan.incomeCents !== null) {
        await db.runAsync(
          'UPDATE months SET income_cents = ? WHERE month = ?',
          plan.incomeCents,
          options.planMonth,
        );
      }
      for (const budget of plan.budgets) {
        if (budget.plannedCents === 0 && !ids.has(foldText(budget.categoryName))) continue;
        await db.runAsync(
          `INSERT INTO monthly_budgets (month, category_id, planned_cents)
           VALUES (?, ?, ?)
           ON CONFLICT(month, category_id)
           DO UPDATE SET planned_cents = excluded.planned_cents`,
          options.planMonth,
          await categoryId(budget.categoryName),
          budget.plannedCents,
        );
      }
    }
  });
  return result;
}

export type MovementImportResult = { imported: number; createdInvestments: number };

export async function importMovements(
  db: SQLiteDatabase,
  rows: readonly MovementRow[],
): Promise<MovementImportResult> {
  for (const row of rows) {
    if (row.status === 'error' || !row.date || row.valueCents <= 0) {
      throw new TypeError(`A linha ${row.line} tem erro e não pode ser importada.`);
    }
  }
  const result: MovementImportResult = { imported: 0, createdInvestments: 0 };
  await runInTransaction(db, async () => {
    const ids = await idsByName(db, 'investments');
    for (const row of rows) {
      const key = foldText(row.investmentName);
      let id = ids.get(key);
      if (id === undefined) {
        await db.runAsync(
          'INSERT INTO investments (name) VALUES (?)',
          row.investmentName.trim().replace(/\s+/g, ' '),
        );
        id = await lastId(db);
        ids.set(key, id);
        result.createdInvestments += 1;
      }
      await db.runAsync(
        'INSERT INTO investment_movements (investment_id, kind, amount_cents, date, note) VALUES (?, ?, ?, ?, ?)',
        id,
        row.kind,
        row.valueCents,
        row.date,
        null,
      );
      result.imported += 1;
    }
  });
  return result;
}
