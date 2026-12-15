import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Fila de transações por conexão.
 *
 * O `withTransactionAsync` do expo-sqlite não é exclusivo: se duas telas
 * (ou o widget) abrirem transações ao mesmo tempo na mesma conexão, a segunda
 * falha com "cannot start a transaction within a transaction", ou as consultas
 * de uma entram no meio da outra. Aqui cada transação espera a anterior terminar.
 *
 * Por que não `withExclusiveTransactionAsync`: ele abre uma segunda conexão,
 * onde `PRAGMA foreign_keys` fica desligado (não dá para ligar dentro de uma
 * transação), e escritas da conexão principal passam a falhar com
 * "database is locked". A fila mantém tudo numa conexão só.
 *
 * Não chame `runInTransaction` de dentro de outra transação: a de dentro
 * esperaria a de fora terminar, para sempre.
 */
const queues = new WeakMap<SQLiteDatabase, Promise<void>>();

export function runInTransaction(db: SQLiteDatabase, task: () => Promise<void>): Promise<void> {
  const previous = queues.get(db) ?? Promise.resolve();
  const current = previous.then(() => db.withTransactionAsync(task));
  // A próxima transação espera esta, mesmo que esta falhe.
  queues.set(
    db,
    current.catch(() => undefined),
  );
  return current;
}
