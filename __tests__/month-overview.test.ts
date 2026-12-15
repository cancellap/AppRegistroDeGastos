import { buildMonthCategoryInputs, categoryBudgetStatus } from '@/domain/month-overview';
import { formatCents } from '@/domain/money';
import { monthLabel, monthLongTitle, monthName, monthTitle } from '@/domain/month';

const categories = [
  { id: 1, name: 'Mercado', icon: 'cart', color: '#111111', archivedAt: null },
  { id: 2, name: 'Antiga sem uso', archivedAt: '2026-01-01' },
  { id: 3, name: 'Antiga com gasto', archivedAt: '2026-01-01' },
  { id: 4, name: 'Antiga com plano', archivedAt: '2026-01-01' },
];

describe('categorias do resumo do mês', () => {
  it('mostra as ativas e só as arquivadas que têm gasto ou planejado', () => {
    const inputs = buildMonthCategoryInputs({
      budgets: [
        { categoryId: 1, plannedCents: 50000 },
        { categoryId: 4, plannedCents: 1000 },
      ],
      spending: [
        { categoryId: 1, categoryName: 'Mercado', totalCents: 12000 },
        { categoryId: 3, categoryName: 'Antiga com gasto', totalCents: 500 },
      ],
      categories,
      savingsIds: new Set([4]),
    });

    expect(inputs).toEqual([
      expect.objectContaining({ categoryId: 1, plannedCents: 50000, spentCents: 12000 }),
      expect.objectContaining({ categoryId: 3, plannedCents: 0, spentCents: 500 }),
      expect.objectContaining({ categoryId: 4, plannedCents: 1000, savings: true }),
    ]);
    expect(inputs[0]).toMatchObject({ icon: 'cart', color: '#111111', savings: false });
  });

  it('não perde planejado nem gasto de categoria que sumiu da lista, sem repetir', () => {
    const inputs = buildMonthCategoryInputs({
      budgets: [{ categoryId: 9, plannedCents: 300 }],
      spending: [
        { categoryId: 9, categoryName: 'Sumiu', totalCents: 100 },
        { categoryId: 8, categoryName: 'Outra', totalCents: 50 },
      ],
      categories: [],
      savingsIds: new Set(),
    });

    expect(inputs).toEqual([
      expect.objectContaining({ categoryId: 9, plannedCents: 300, spentCents: 100 }),
      expect.objectContaining({ categoryId: 8, categoryName: 'Outra', spentCents: 50 }),
    ]);
  });
});

describe('situação da categoria', () => {
  it('gasto: sobra ou passou', () => {
    expect(categoryBudgetStatus(false, 1000)).toEqual({
      text: `sobram ${formatCents(1000)}`,
      over: false,
    });
    expect(categoryBudgetStatus(false, -250)).toEqual({
      text: `passou ${formatCents(250)}`,
      over: true,
    });
  });

  it('poupança: guardar mais do que o planejado não é estouro', () => {
    expect(categoryBudgetStatus(true, 500).text).toBe(`faltam guardar ${formatCents(500)}`);
    expect(categoryBudgetStatus(true, 0).text).toBe('meta atingida ✓');
    expect(categoryBudgetStatus(true, -500)).toEqual({
      text: `guardou ${formatCents(500)} a mais`,
      over: false,
    });
  });
});

describe('nomes de mês', () => {
  it('formata o mesmo mês dos jeitos usados nas telas', () => {
    expect(monthName('2026-03')).toBe('março');
    expect(monthTitle('2026-03')).toBe('Março 2026');
    expect(monthLabel('2026-03')).toBe('março de 2026');
    expect(monthLongTitle('2026-03')).toBe('Março de 2026');
  });
});
