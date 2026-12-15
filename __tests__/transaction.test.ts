import type { SQLiteDatabase } from 'expo-sqlite';

import { runInTransaction } from '@/db/transaction';

/** Conexão falsa que, como o SQLite, recusa transação dentro de transação. */
function fakeDatabase() {
  const log: string[] = [];
  let open = false;
  const db = {
    async withTransactionAsync(task: () => Promise<void>) {
      if (open) throw new Error('cannot start a transaction within a transaction');
      open = true;
      log.push('BEGIN');
      try {
        await task();
        log.push('COMMIT');
      } catch (error) {
        log.push('ROLLBACK');
        throw error;
      } finally {
        open = false;
      }
    },
  };
  return { db: db as unknown as SQLiteDatabase, log };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('runInTransaction', () => {
  it('faz a segunda transação esperar a primeira em vez de falhar', async () => {
    const { db, log } = fakeDatabase();

    await Promise.all([
      runInTransaction(db, async () => {
        log.push('a1');
        await tick();
        log.push('a2');
      }),
      runInTransaction(db, async () => {
        log.push('b');
      }),
    ]);

    expect(log).toEqual(['BEGIN', 'a1', 'a2', 'COMMIT', 'BEGIN', 'b', 'COMMIT']);
  });

  it('segue a fila depois de uma transação que falhou e devolve o erro a quem chamou', async () => {
    const { db, log } = fakeDatabase();

    const failed = runInTransaction(db, async () => {
      throw new Error('falhou');
    });
    const next = runInTransaction(db, async () => {
      log.push('depois');
    });

    await expect(failed).rejects.toThrow('falhou');
    await next;
    expect(log).toEqual(['BEGIN', 'ROLLBACK', 'BEGIN', 'depois', 'COMMIT']);
  });

  it('não segura conexões diferentes na mesma fila', async () => {
    const first = fakeDatabase();
    const second = fakeDatabase();
    let release: () => void = () => undefined;

    const slow = runInTransaction(
      first.db,
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    await runInTransaction(second.db, async () => undefined);

    expect(second.log).toEqual(['BEGIN', 'COMMIT']);
    release();
    await slow;
  });
});
