/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { ReactElement } from 'react';

import { exportBackup, restoreBackup } from '@/../src/db/backup';
import { createCategory, archiveCategory, setCategorySavings } from '@/../src/db/categories';
import { getOrCreateMonth, setMonthlyBudget, updateMonthlyIncome } from '@/../src/db/months';
import { getFreeToSpend, getQuickCategories, getQuickLaunchData } from '@/../src/db/quick-launch';
import { initializeDatabase, MIGRATION_NAMES } from '@/../src/db/schema';
import { getFlag, setFlag, SETTINGS } from '@/../src/db/settings';
import { insertTransaction } from '@/../src/db/transactions';
import { parseBackup } from '@/../src/domain/backup';
import {
  launchHref,
  launchUri,
  parseCategoryParam,
  pickQuickCategories,
} from '@/../src/domain/quick-launch';
import { shortcutItems } from '@/../src/quick-launch';
import { QuickLaunchWidget } from '@/../src/widgets/quick-launch-widget';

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

describe('escolha das categorias do lançamento rápido', () => {
  const usage = (categoryId: number, count: number, lastDate: string, lastId = 1) => ({
    categoryId,
    count,
    lastDate,
    lastId,
  });

  it('ordena pelas mais usadas e desempata pela mais recente', () => {
    expect(
      pickQuickCategories(
        [
          usage(1, 2, '2026-12-01'),
          usage(2, 5, '2026-12-02'),
          usage(3, 2, '2026-12-10'),
          usage(4, 1, '2026-12-14'),
        ],
        [1, 2, 3, 4],
      ),
    ).toEqual([2, 3, 1]);
  });

  it('no mesmo dia, desempata pelo gasto lançado por último', () => {
    expect(
      pickQuickCategories([usage(1, 1, '2026-12-10', 5), usage(2, 1, '2026-12-10', 9)], [1, 2], 1),
    ).toEqual([2]);
  });

  it('ignora arquivadas e completa com a ordem do app', () => {
    expect(
      pickQuickCategories([usage(9, 10, '2026-12-10'), usage(3, 1, '2026-12-10')], [5, 3, 7, 8]),
    ).toEqual([3, 5, 7]);
  });

  it('sem histórico usa as 3 primeiras categorias', () => {
    expect(pickQuickCategories([], [4, 2, 6, 1])).toEqual([4, 2, 6]);
  });
});

describe('links do lançamento rápido', () => {
  it('monta a rota e o link do app', () => {
    expect(launchHref()).toBe('/lancamento');
    expect(launchHref(3)).toBe('/lancamento?categoria=3');
    expect(launchUri('gerenciadordegastos', 3)).toBe(
      'gerenciadordegastos://lancamento?categoria=3',
    );
    expect(launchUri('gerenciadordegastos')).toBe('gerenciadordegastos://lancamento');
  });

  it('só aceita categoria ativa no parâmetro', () => {
    expect(parseCategoryParam('3', [1, 3])).toBe(3);
    expect(parseCategoryParam(['3'], [3])).toBe(3);
    expect(parseCategoryParam('4', [1, 3])).toBeNull();
    expect(parseCategoryParam('abc', [1, 3])).toBeNull();
    expect(parseCategoryParam('-1', [1, 3])).toBeNull();
    expect(parseCategoryParam(undefined, [1, 3])).toBeNull();
  });

  it('atalhos do ícone: Novo gasto e uma entrada por categoria', () => {
    const items = shortcutItems({
      categories: [{ id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' }],
      month: '2026-12',
      freeToSpendCents: null,
    });
    expect(items.map((item) => [item.title, item.params?.href])).toEqual([
      ['Novo gasto', '/lancamento'],
      ['Transporte', '/lancamento?categoria=2'],
    ]);
  });
});

type Node = ReactElement<{ children?: unknown; clickActionData?: { uri?: string }; text?: string }>;
function collect(node: unknown, found: { uris: string[]; texts: string[] }) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, found));
    return found;
  }
  const element = node as Node;
  if (element.props.clickActionData?.uri) found.uris.push(element.props.clickActionData.uri);
  if (element.props.text) found.texts.push(element.props.text);
  collect(element.props.children, found);
  return found;
}

describe('widget da tela inicial', () => {
  const categories = [
    { id: 2, name: 'Transporte', color: '#2563EB' },
    { id: 5, name: 'Lazer', color: '#9333EA' },
  ];

  it('cada botão abre o Novo gasto com a sua categoria', () => {
    const { uris, texts } = collect(QuickLaunchWidget({ categories, freeToSpendCents: null }), {
      uris: [],
      texts: [],
    });
    expect(uris).toEqual([
      'gerenciadordegastos://lancamento',
      'gerenciadordegastos://lancamento?categoria=2',
      'gerenciadordegastos://lancamento?categoria=5',
    ]);
    expect(texts.join(' ')).not.toContain('R$');
  });

  it('mostra o Livre para gastar só quando pedido', () => {
    const { texts } = collect(QuickLaunchWidget({ categories, freeToSpendCents: 45500 }), {
      uris: [],
      texts: [],
    });
    expect(texts.join(' ').replace(/\s/g, ' ')).toContain('R$ 455,00');
  });
});

describe('dados do lançamento rápido no banco', () => {
  let connection: DatabaseSync;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    ({ connection, db } = memoryDatabase());
    await initializeDatabase(db);
  });
  afterEach(() => connection.close());

  it('usa os últimos 30 dias e esquece categorias arquivadas', async () => {
    const all = await db.getAllAsync<{ id: number; name: string }>(
      'SELECT id, name FROM categories WHERE archived_at IS NULL ORDER BY category_order',
    );
    const [first, second, third] = all;
    const lazer = all.find((category) => category.name === 'Lazer') as { id: number };
    // Antigo (fora da janela) não conta.
    for (let i = 0; i < 5; i += 1) await insertTransaction(db, 100, first.id, '2026-10-01');
    await insertTransaction(db, 100, lazer.id, '2026-12-10');
    await insertTransaction(db, 100, lazer.id, '2026-12-11');
    await insertTransaction(db, 100, third.id, '2026-11-16');

    let quick = await getQuickCategories(db, '2026-12-15');
    expect(quick.map((category) => category.id)).toEqual([lazer.id, third.id, first.id]);

    await archiveCategory(db, lazer.id);
    quick = await getQuickCategories(db, '2026-12-15');
    expect(quick.map((category) => category.id)).toEqual([third.id, first.id, second.id]);
  });

  it('Livre para gastar igual ao da aba Mês, sem criar mês', async () => {
    expect(await getFreeToSpend(db, '2026-12')).toBeNull();
    expect(
      await db.getFirstAsync('SELECT month FROM months WHERE month = ?', '2026-12'),
    ).toBeNull();

    await getOrCreateMonth(db, '2026-12');
    await updateMonthlyIncome(db, '2026-12', 320000);
    await createCategory(db, 'Viagem');
    await createCategory(db, 'Reserva');
    const idOf = async (name: string) =>
      (
        (await db.getFirstAsync<{ id: number }>(
          'SELECT id FROM categories WHERE name = ?',
          name,
        )) as { id: number }
      ).id;
    const lazer = await idOf('Viagem');
    const poupanca = await idOf('Reserva');
    await setCategorySavings(db, poupanca, true);
    await setMonthlyBudget(db, '2026-12', lazer, 50000);
    await setMonthlyBudget(db, '2026-12', poupanca, 100000);
    await insertTransaction(db, 12000, lazer, '2026-12-03');
    await insertTransaction(db, 100000, poupanca, '2026-12-03');

    expect(await getFreeToSpend(db, '2026-12')).toBe(38000);
  });

  it('o widget só recebe valor com a opção ligada', async () => {
    await getOrCreateMonth(db, '2026-12');
    expect((await getQuickLaunchData(db, '2026-12-15')).freeToSpendCents).toBeNull();
    await setFlag(db, SETTINGS.widgetShowsFreeToSpend, true);
    expect((await getQuickLaunchData(db, '2026-12-15')).freeToSpendCents).toEqual(
      expect.any(Number),
    );
  });

  it('preferências entram no backup e backup antigo não as apaga', async () => {
    await setFlag(db, SETTINGS.widgetShowsFreeToSpend, true);
    const backup = await exportBackup(db);
    expect(backup.settings).toEqual({ [SETTINGS.widgetShowsFreeToSpend]: '1' });

    await setFlag(db, SETTINGS.widgetShowsFreeToSpend, false);
    const parsed = parseBackup(JSON.stringify(backup), MIGRATION_NAMES);
    if (!parsed.ok) throw new Error(parsed.error);
    await restoreBackup(db, parsed.backup);
    expect(await getFlag(db, SETTINGS.widgetShowsFreeToSpend)).toBe(true);

    const { settings: _settings, ...old } = backup;
    await setFlag(db, SETTINGS.widgetShowsFreeToSpend, false);
    const oldParsed = parseBackup(JSON.stringify(old), MIGRATION_NAMES);
    if (!oldParsed.ok) throw new Error(oldParsed.error);
    await restoreBackup(db, oldParsed.backup);
    expect(await getFlag(db, SETTINGS.widgetShowsFreeToSpend)).toBe(false);
  });
});
