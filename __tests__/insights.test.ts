import {
  alertAfterSave,
  budgetAlerts,
  donutSlices,
  searchTransactions,
  usedPercent,
} from '../src/domain/insights';
import type { MonthCategorySummary } from '../src/domain/month';
import type { Transaction } from '../src/db/transactions';

function category(
  id: number,
  name: string,
  plannedCents: number,
  spentCents: number,
  savings = false,
): MonthCategorySummary {
  return {
    categoryId: id,
    categoryName: name,
    plannedCents,
    spentCents,
    savings,
    differenceCents: plannedCents - spentCents,
    collapsed: false,
  };
}

describe('alertas de 80% do planejado', () => {
  it('lista só categorias de gasto a partir de 80%, da mais apertada', () => {
    const alerts = budgetAlerts([
      category(1, 'Mercado', 100000, 79999),
      category(2, 'Lazer', 50000, 40000),
      category(3, 'Uber', 20000, 26000),
      category(4, 'Poupança', 10000, 50000, true),
      category(5, 'Sem plano', 0, 9000),
    ]);
    expect(alerts).toEqual([
      { categoryId: 3, categoryName: 'Uber', percent: 130, over: true },
      { categoryId: 2, categoryName: 'Lazer', percent: 80, over: false },
    ]);
  });

  it('arredonda para baixo para não avisar antes da hora', () => {
    expect(usedPercent(7999, 10000)).toBe(79);
    expect(usedPercent(1, 0)).toBeNull();
  });

  it('avisa ao cruzar 80% e ao passar do planejado, sem repetir', () => {
    expect(alertAfterSave('Lazer', 7000, 8500, 10000)).toBe('Lazer já usou 85% do planejado.');
    expect(alertAfterSave('Lazer', 8500, 9000, 10000)).toBeNull();
    expect(alertAfterSave('Lazer', 9000, 10500, 10000)).toBe('Lazer passou do planejado (105%).');
    expect(alertAfterSave('Lazer', 1000, 2000, 10000)).toBeNull();
    expect(alertAfterSave('Lazer', 0, 2000, 0)).toBeNull();
  });
});

describe('fatias da rosca', () => {
  it('ordena, ignora zeros e junta o resto em "Outras"', () => {
    const slices = donutSlices(
      [
        { key: 'a', label: 'A', cents: 100, color: '#111111' },
        { key: 'b', label: 'B', cents: 400, color: '#222222' },
        { key: 'c', label: 'C', cents: 300, color: null },
        { key: 'd', label: 'D', cents: 200, color: '#444444' },
        { key: 'z', label: 'Z', cents: 0, color: '#555555' },
      ],
      3,
    );
    expect(slices.map((slice) => [slice.label, slice.cents])).toEqual([
      ['B', 400],
      ['C', 300],
      ['Outras', 300],
    ]);
    expect(slices.reduce((sum, slice) => sum + slice.share, 0)).toBeCloseTo(1);
  });

  it('sem gastos não tem fatias', () => {
    expect(donutSlices([{ key: 'a', label: 'A', cents: 0, color: null }])).toEqual([]);
  });
});

describe('busca nos gastos', () => {
  const items: Transaction[] = [
    {
      id: 1,
      valueCents: 4290,
      date: '2026-11-02',
      description: 'Pão de Açúcar',
      categoryId: 1,
      categoryName: 'Mercado',
      categoryArchived: false,
    },
    {
      id: 2,
      valueCents: 123456,
      date: '2026-10-05',
      description: 'Aluguel',
      categoryId: 2,
      categoryName: 'Casa',
      categoryArchived: false,
    },
    {
      id: 3,
      valueCents: 1500,
      date: '2026-09-09',
      description: null,
      categoryId: 3,
      categoryName: 'Farmácia',
      categoryArchived: false,
    },
  ];

  it('acha por descrição sem ligar para acentos e maiúsculas', () => {
    expect(searchTransactions(items, 'acucar').map((item) => item.id)).toEqual([1]);
  });

  it('acha pelo nome da categoria', () => {
    expect(searchTransactions(items, 'farmacia').map((item) => item.id)).toEqual([3]);
  });

  it('acha pelo valor exato, com ou sem R$ e milhar', () => {
    expect(searchTransactions(items, '42,90').map((item) => item.id)).toEqual([1]);
    expect(searchTransactions(items, 'R$ 1.234,56').map((item) => item.id)).toEqual([2]);
    expect(searchTransactions(items, '15').map((item) => item.id)).toEqual([3]);
  });

  it('busca vazia não devolve nada', () => {
    expect(searchTransactions(items, '   ')).toEqual([]);
  });
});

describe('cores da rosca', () => {
  it('mantém a cor da categoria e troca só a que repete uma fatia maior', () => {
    const slices = donutSlices([
      { key: '1', label: 'Alimentação', cents: 500, color: '#EA580C' },
      { key: '2', label: 'Necessidades', cents: 300, color: '#EA580C' },
      { key: '3', label: 'Transporte', cents: 200, color: '#2563EB' },
    ]);
    expect(slices.map((slice) => slice.color)).toEqual(['#EA580C', '#00B894', '#2563EB']);
  });
});
