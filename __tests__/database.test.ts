import { initializeDatabase } from '@/../src/db/schema';

type Row = Record<string, unknown>;

/**
 * Banco SQLite mínimo em memória para os testes da migração. Ele implementa
 * somente as operações usadas por initializeDatabase e pelas migrations.
 */
class BancoSQLiteEmMemoria {
  private readonly tables = new Set<string>();
  private readonly rows = new Map<string, Row[]>();

  async execAsync(sql: string): Promise<void> {
    if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
      this.criarTabela('schema_migrations');
    }
    if (sql.includes('CREATE TABLE IF NOT EXISTS categories')) {
      this.criarTabela('categories');
    }
    if (sql.includes('CREATE TABLE IF NOT EXISTS transactions')) {
      this.criarTabela('transactions');
    }
  }

  async getFirstAsync<T>(sql: string): Promise<T | null> {
    if (sql.includes("name = 'schema_migrations'")) {
      return this.tables.has('schema_migrations')
        ? ({ name: 'schema_migrations' } as T)
        : null;
    }
    if (sql === 'SELECT COUNT(*) AS count FROM categories') {
      return ({ count: this.rows.get('categories')?.length ?? 0 } as T);
    }
    return null;
  }

  async getAllAsync<T>(sql: string): Promise<T[]> {
    if (sql === 'SELECT name FROM schema_migrations') {
      return (this.rows.get('schema_migrations') ?? []) as T[];
    }
    return [];
  }

  async runAsync(sql: string, ...values: unknown[]): Promise<void> {
    if (sql === 'INSERT INTO schema_migrations (name) VALUES (?)') {
      this.rows.get('schema_migrations')?.push({ name: values[0] });
    }
    if (sql === 'INSERT INTO categories (name) VALUES (?), (?)') {
      const categories = this.rows.get('categories');
      if (!categories) return;
      categories.push(
        { id: categories.length + 1, name: values[0], archived_at: null },
        { id: categories.length + 2, name: values[1], archived_at: null },
      );
    }
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    await task();
  }

  criarTabela(nome: string, registros: Row[] = []): void {
    this.tables.add(nome);
    if (!this.rows.has(nome)) this.rows.set(nome, registros);
  }

  registros(nome: string): Row[] {
    return this.rows.get(nome) ?? [];
  }
}

const comoDatabase = (db: BancoSQLiteEmMemoria) => db as never;

describe('inicialização e migração do banco', () => {
  it('cria as categorias iniciais em um banco novo', async () => {
    const db = new BancoSQLiteEmMemoria();

    await initializeDatabase(comoDatabase(db));

    expect(db.registros('categories')).toEqual([
      { id: 1, name: 'Alimentação', archived_at: null },
      { id: 2, name: 'Transporte', archived_at: null },
    ]);
  });

  it('executa a inicialização duas vezes sem duplicar categorias ou migrations', async () => {
    const db = new BancoSQLiteEmMemoria();

    await initializeDatabase(comoDatabase(db));
    await initializeDatabase(comoDatabase(db));

    expect(db.registros('categories')).toHaveLength(2);
    expect(db.registros('schema_migrations')).toHaveLength(2);
  });

  it('registra a migration inicial em schema_migrations', async () => {
    const db = new BancoSQLiteEmMemoria();

    await initializeDatabase(comoDatabase(db));

    expect(db.registros('schema_migrations')).toEqual([
      { name: '001_initial' },
      { name: '002_initial_categories' },
    ]);
  });

  it('preserva tabelas e registros existentes durante a inicialização', async () => {
    const categorias = [
      { id: 7, name: 'Casa', archived_at: null },
      { id: 8, name: 'Antiga', archived_at: '2026-01-01T00:00:00Z' },
    ];
    const transacoes = [
      { id: 3, value_cents: 1250, date: '2026-10-23', category_id: 7 },
    ];
    const db = new BancoSQLiteEmMemoria();
    db.criarTabela('categories', categorias);
    db.criarTabela('transactions', transacoes);

    await initializeDatabase(comoDatabase(db));

    expect(db.registros('categories')).toEqual(categorias);
    expect(db.registros('transactions')).toEqual(transacoes);
  });

  it('preserva vínculos de transações com categorias existentes', async () => {
    const categorias = [{ id: 7, name: 'Casa', archived_at: null }];
    const transacoes = [
      { id: 3, value_cents: 1250, date: '2026-10-23', category_id: 7 },
    ];
    const db = new BancoSQLiteEmMemoria();
    db.criarTabela('categories', categorias);
    db.criarTabela('transactions', transacoes);

    await initializeDatabase(comoDatabase(db));

    expect(db.registros('categories')).toEqual(categorias);
    expect(db.registros('transactions')[0]).toMatchObject({ category_id: 7 });
  });
});
