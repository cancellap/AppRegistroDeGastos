import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import MonthScreen from '@/app/(tabs)/index';
import {
  getCategories,
  getMonth,
  getMonthlyReport,
  getOrCreateMonth,
  previewMonth,
  getSavingsCategoryIds,
  getTransactionsForMonth,
} from '@/db';

const mockPush = jest.fn();
/** Efeitos de foco montados agora, para simular voltar para a tela. */
const mockFocusEffects = new Set<() => void | (() => void)>();

let mockMonthParams: { mes?: string } = {};
jest.mock('expo-router', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useLocalSearchParams: () => mockMonthParams,
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockReact.useEffect(() => {
        mockFocusEffects.add(effect);
        const cleanup = effect();
        return () => {
          mockFocusEffects.delete(effect);
          cleanup?.();
        };
      }, [effect]);
    },
  };
});

jest.mock('expo-sqlite', () => {
  const mockDb = {};
  return { useSQLiteContext: () => mockDb };
});

jest.mock('@/hooks/use-color-scheme', () => ({
  useColorScheme: () => 'light',
}));

jest.mock('@/domain/date', () => ({
  localDateString: () => '2027-01-15',
  formatDateForDisplay: (date: string) => date,
}));

jest.mock('@/domain/money', () => ({
  formatCents: (cents: number) => `R$ ${cents}`,
}));

jest.mock('@/db', () => ({
  applyRecurringExpenses: jest.fn().mockResolvedValue(0),
  getCategories: jest.fn(),
  getMonth: jest.fn(),
  getMonthlyReport: jest.fn(),
  getOrCreateMonth: jest.fn(),
  getSavingsCategoryIds: jest.fn(),
  getTransactionsForMonth: jest.fn(),
  previewMonth: jest.fn(),
}));

const plan = {
  month: '2027-01',
  incomeCents: 500000,
  budgets: [{ categoryId: 1, plannedCents: 20000 }],
};

describe('tela Mês', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getMonth).mockResolvedValue(null);
    jest.mocked(getOrCreateMonth).mockResolvedValue(plan);
    jest.mocked(previewMonth).mockImplementation(async (_db, month) => ({
      plan: { ...plan, month },
      exists: false,
      source: '2027-01',
    }));
    jest.mocked(getTransactionsForMonth).mockResolvedValue([]);
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2027-01',
      totalCents: 0,
      categories: [],
    });
    jest.mocked(getSavingsCategoryIds).mockResolvedValue(new Set());
    jest.mocked(getCategories).mockResolvedValue([
      {
        id: 1,
        name: 'Lazer',
        icon: 'gift',
        color: '#EA580C',
        archivedAt: null,
      },
    ]);
  });

  afterEach(cleanup);

  async function renderScreen() {
    const screen = await render(<MonthScreen />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    return screen;
  }

  it('cria/carrega o mês atual e mostra renda, gastos e estado vazio', async () => {
    const screen = await renderScreen();

    await waitFor(() =>
      expect(getOrCreateMonth).toHaveBeenCalledWith(expect.anything(), '2027-01'),
    );
    expect(getTransactionsForMonth).toHaveBeenCalledWith(expect.anything(), '2027-01');
    expect(screen.getByText('Livre para gastar')).toBeTruthy();
    expect(screen.getByText('R$ 20000')).toBeTruthy();
    expect(screen.getByText('R$ 500000')).toBeTruthy();
    expect(screen.getByText('Nenhum gasto neste mês.')).toBeTruthy();
  });

  it('ao voltar para a tela recarrega sem trocar o conteúdo por um carregando', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByText('Livre para gastar')).toBeTruthy());

    let finish: (value: never[]) => void = () => undefined;
    jest.mocked(getTransactionsForMonth).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () => {
      mockFocusEffects.forEach((effect) => effect());
      await Promise.resolve();
    });

    expect(getTransactionsForMonth).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Carregando mês')).toBeNull();
    expect(screen.getByText('Livre para gastar')).toBeTruthy();

    await act(async () => {
      finish([]);
      await Promise.resolve();
    });
  });

  it('mostra descrição do gasto no mês e usa categoria como fallback', async () => {
    jest.mocked(getTransactionsForMonth).mockResolvedValue([
      {
        id: 2,
        valueCents: 500,
        date: '2027-01-15',
        description: 'Uber',
        categoryId: 1,
        categoryName: 'Transporte',
        categoryArchived: false,
      },
      {
        id: 1,
        valueCents: 700,
        date: '2027-01-14',
        description: null,
        categoryId: 1,
        categoryName: 'Alimentação',
        categoryArchived: false,
      },
    ]);

    const screen = await renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Uber')).toBeTruthy();
      expect(screen.getByText('Alimentação')).toBeTruthy();
    });
  });

  it('não lista categoria arquivada sem gasto ou planejado no mês', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Casa', icon: 'house', color: '#16A34A', archivedAt: null },
      { id: 2, name: 'Treco', icon: 'tag', color: '#6B7280', archivedAt: '2027-01-10' },
    ]);
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2027-01',
      totalCents: 0,
      categories: [],
    });
    jest.mocked(getOrCreateMonth).mockResolvedValue({
      month: '2027-01',
      incomeCents: 500000,
      budgets: [{ categoryId: 1, plannedCents: 20000 }],
    });
    const screen = await renderScreen();

    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());
    expect(screen.queryByText('Treco')).toBeNull();
  });

  it('mantém categoria arquivada que tem gasto no mês', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 2, name: 'Treco', icon: 'tag', color: '#6B7280', archivedAt: '2027-01-10' },
      ]);
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2027-01',
      totalCents: 1254,
      categories: [
        { categoryId: 2, categoryName: 'Treco', categoryArchived: true, totalCents: 1254 },
      ],
    });
    jest.mocked(getOrCreateMonth).mockResolvedValue({
      month: '2027-01',
      incomeCents: 500000,
      budgets: [],
    });
    const screen = await renderScreen();

    await waitFor(() => expect(screen.getAllByText('Treco').length).toBeGreaterThan(0));
    expect(screen.getByText('passou R$ 1254')).toBeTruthy();
  });

  it('mantém categoria arquivada que tem planejado no mês', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 2, name: 'Treco', icon: 'tag', color: '#6B7280', archivedAt: '2027-01-10' },
      ]);
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2027-01',
      totalCents: 0,
      categories: [],
    });
    jest.mocked(getOrCreateMonth).mockResolvedValue({
      month: '2027-01',
      incomeCents: 500000,
      budgets: [{ categoryId: 2, plannedCents: 30000 }],
    });
    const screen = await renderScreen();

    await waitFor(() => expect(screen.getAllByText('Treco').length).toBeGreaterThan(0));
    expect(screen.getByText('sobram R$ 30000')).toBeTruthy();
  });

  it('mostra categoria estourada, livre para gastar e detalhe do mês', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Lazer', icon: 'gift', color: '#EA580C', archivedAt: null },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB', archivedAt: null },
      { id: 3, name: 'Poupança', icon: 'gift', color: '#16A34A', archivedAt: null },
    ]);
    jest.mocked(getSavingsCategoryIds).mockResolvedValue(new Set([3]));
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2027-01',
      totalCents: 50000,
      categories: [
        { categoryId: 1, categoryName: 'Lazer', categoryArchived: false, totalCents: 40000 },
        { categoryId: 2, categoryName: 'Transporte', categoryArchived: false, totalCents: 10000 },
      ],
    });
    jest.mocked(getOrCreateMonth).mockResolvedValue({
      month: '2027-01',
      incomeCents: 320000,
      budgets: [
        { categoryId: 1, plannedCents: 35000 },
        { categoryId: 2, plannedCents: 35000 },
        { categoryId: 3, plannedCents: 150000 },
      ],
    });
    const screen = await renderScreen();

    await waitFor(() => expect(screen.getAllByText('Lazer').length).toBeGreaterThan(0));
    expect(screen.getByText('passou R$ 5000')).toBeTruthy();
    expect(screen.getByText('R$ 20000')).toBeTruthy();
    expect(screen.getByText('faltam guardar R$ 150000')).toBeTruthy();
    expect(screen.getByText('R$ 40000 de R$ 35000')).toBeTruthy();
    // Alerta de 80%: só Lazer (114%); Transporte usou 28%.
    expect(screen.getByText('Uma categoria perto do limite')).toBeTruthy();
    expect(screen.getByText('passou · 114%')).toBeTruthy();
    // Resumo da rosca leva aos gráficos do mês.
    await fireEvent.press(screen.getByLabelText('Ver gráficos do mês'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/graficos', params: { month: '2027-01' } });

    fireEvent.press(screen.getByLabelText('Ver detalhe do mês'));
    await waitFor(() => {
      expect(screen.getByText('Planejado')).toBeTruthy();
      expect(screen.getByText('Não planejado')).toBeTruthy();
    });
  });

  it('não mostra aviso de cópia para um mês já existente', async () => {
    jest.mocked(getMonth).mockResolvedValueOnce(plan);
    const screen = await renderScreen();

    await waitFor(() => expect(screen.getByText('Renda')).toBeTruthy());
    expect(screen.queryByText(/Mês novo:/)).toBeNull();
    expect(getOrCreateMonth).not.toHaveBeenCalled();
  });

  it('navega corretamente de janeiro para dezembro do ano anterior', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Mês anterior')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Mês anterior'));

    await waitFor(() => {
      expect(getMonth).toHaveBeenCalledWith(expect.anything(), '2026-12');
      expect(getTransactionsForMonth).toHaveBeenCalledWith(expect.anything(), '2026-12');
    });
    expect(screen.getByLabelText('Selecionar mês, dezembro de 2026')).toBeTruthy();
  });

  it('permite escolher mês e ano no seletor', async () => {
    const screen = await renderScreen();
    await waitFor(() =>
      expect(screen.getByLabelText('Selecionar mês, janeiro de 2027')).toBeTruthy(),
    );

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Selecionar mês, janeiro de 2027'));
    });
    expect(screen.getByLabelText('Selecionar fevereiro de 2027')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Selecionar fevereiro de 2027'));
    });

    await waitFor(() =>
      expect(getTransactionsForMonth).toHaveBeenCalledWith(expect.anything(), '2027-02'),
    );
    expect(screen.getByLabelText('Selecionar mês, fevereiro de 2027')).toBeTruthy();
  });

  it('avisa quando há dados copiados e oferece atalho para ajustar', async () => {
    jest.mocked(getMonth).mockResolvedValueOnce(null);
    jest.mocked(getOrCreateMonth).mockResolvedValueOnce(plan);
    const screen = await renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Renda e planejado copiados do mês anterior.')).toBeTruthy();
    });
    fireEvent.press(screen.getByLabelText('Ajustar renda e planejados'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/planejamento',
      params: { month: '2027-01' },
    });
  });

  it('mês futuro aparece como prévia, sem ser criado', async () => {
    const screen = await renderScreen();
    await waitFor(() =>
      expect(getOrCreateMonth).toHaveBeenCalledWith(expect.anything(), '2027-01'),
    );
    jest.mocked(getOrCreateMonth).mockClear();

    fireEvent.press(screen.getByLabelText('Próximo mês'));

    await waitFor(() => {
      expect(screen.getByText('Prévia com a renda e o planejado do mês anterior.')).toBeTruthy();
    });
    expect(previewMonth).toHaveBeenCalledWith(expect.anything(), '2027-02');
    expect(getOrCreateMonth).not.toHaveBeenCalled();
  });

  it('mostra erro recuperável quando os dados do mês não carregam', async () => {
    jest.mocked(getMonth).mockRejectedValueOnce(new Error('falha'));
    const screen = await renderScreen();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Não foi possível carregar este mês. Tente novamente.',
      );
    });
    expect(screen.getByLabelText('Tentar carregar o mês novamente')).toBeTruthy();
  });

  it('mantém o botão adicionar acessível para iniciar um gasto', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Adicionar gasto')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Adicionar gasto'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/lancamento',
      params: { month: '2027-01' },
    });
  });

  it('mantém acessível o fluxo de consulta e edição de gastos', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Ver e editar gastos')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Ver e editar gastos'));

    expect(mockPush).toHaveBeenCalledWith('/explore');
  });

  it('mantém acessível o gerenciamento de categorias', async () => {
    const screen = await renderScreen();
    await waitFor(() => expect(screen.getByLabelText('Gerenciar categorias')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Gerenciar categorias'));

    expect(mockPush).toHaveBeenCalledWith('/categorias');
  });

  it('leva para importar da planilha e backup', async () => {
    const screen = await renderScreen();
    await waitFor(() =>
      expect(screen.getByLabelText('Importar da planilha e fazer backup')).toBeTruthy(),
    );

    fireEvent.press(screen.getByLabelText('Importar da planilha e fazer backup'));

    expect(mockPush).toHaveBeenCalledWith('/dados');
  });

  it('mantém acessível o planejamento do mês selecionado', async () => {
    const screen = await renderScreen();
    await waitFor(() => {
      expect(screen.getByLabelText('Ajustar renda e planejados do mês')).toBeTruthy();
    });

    fireEvent.press(screen.getByLabelText('Ajustar renda e planejados do mês'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/planejamento',
      params: { month: '2027-01' },
    });
  });
});
