/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

import { initializeDatabase } from '@/../src/db/schema';
import { checkDatabaseSchema, EXPECTED_SCHEMA } from '@/../src/db/schema-check';

/** Adaptador mínimo da API assíncrona do Expo para um SQLite real em memória. */
function memoryDatabase() {
  const connection = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => {
      connection.exec(sql);
    },
    getAllAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).all(...values),
    getFirstAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).get(...values) ?? null,
    runAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).run(...values),
    withTransactionAsync: async (task: () => Promise<void>) => {
      connection.exec('BEGIN');
      try {
        await task();
        connection.exec('COMMIT');
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  return { connection, db };
}

describe('conferência do formato do banco', () => {
  it('a lista esperada é exatamente o que as migrações criam num banco novo', async () => {
    const { connection, db } = memoryDatabase();
    await initializeDatabase(db);
    const tables = connection
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as { name: string }[];
    const actual = Object.fromEntries(
      tables.map(({ name }) => [
        name,
        (connection.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).map(
          (column) => column.name,
        ),
      ]),
    );
    // Se falhar depois de uma migração nova: atualize EXPECTED_SCHEMA em src/db/schema-check.ts.
    expect(actual).toEqual(EXPECTED_SCHEMA);
    await expect(checkDatabaseSchema(db)).resolves.toEqual([]);
    connection.close();
  });

  it('aponta a tabela velha do protótipo de mensalidades antes do conserto', async () => {
    const { connection, db } = memoryDatabase();
    await initializeDatabase(db);
    connection.exec(`
      DROP TABLE recurring_occurrences;
      CREATE TABLE recurring_occurrences (
        rule_id INTEGER NOT NULL, month TEXT NOT NULL, transaction_id INTEGER NOT NULL
      );
    `);
    await expect(checkDatabaseSchema(db)).resolves.toEqual([
      'A tabela recurring_occurrences está sem as colunas: recurrence_id.',
      'A tabela recurring_occurrences tem colunas obrigatórias que o app não conhece: rule_id, transaction_id.',
    ]);
    connection.close();
  });

  it('aponta tabela que falta e ignora coluna extra opcional', async () => {
    const { connection, db } = memoryDatabase();
    await initializeDatabase(db);
    connection.exec('DROP TABLE debts; ALTER TABLE months ADD COLUMN nota TEXT;');
    await expect(checkDatabaseSchema(db)).resolves.toEqual(['A tabela debts não existe.']);
    connection.close();
  });
});
