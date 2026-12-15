import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import QuickExpenseScreen from '@/lancamento';
import RecurringExpensesScreen from '@/mensalidades';
import {
  applyRecurringExpenses,
  endRecurringExpense,
  getActiveCategories,
  getLastCategoryId,
  getRecurringExpenses,
  insertRecurringTransaction,
  insertTransaction,
  pauseRecurringExpense,
  updateRecurringExpense,
  type Category,
  type RecurringExpense,
} from '@/../src/db';
import { useLaunchDateStore } from '@/../src/stores/launch-date';
import { WithToast } from '../test-utils/with-toast';
import { clearErrorLog, useErrorLogStore } from '@/../src/feedback/error-log';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));
let mockSearchParams: { month?: string } = {};
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/../src/db', () => ({
  applyRecurringExpenses: jest.fn(),
  endRecurringExpense: jest.fn(),
  getActiveCategories: jest.fn(),
  getDescriptionSuggestions: jest.fn().mockResolvedValue([]),
  getLastCategoryId: jest.fn(),
  getRecurringExpenses: jest.fn(),
  insertRecurringTransaction: jest.fn(),
  insertTransaction: jest.fn(),
  pauseRecurringExpense: jest.fn(),
  resumeRecurringExpense: jest.fn(),
  updateRecurringExpense: jest.fn(),
}));

const categories: Category[] = [
  { id: 1, name: 'Mensalidades', icon: 'tag', color: '#6B7280' },
  { id: 2, name: 'Lazer', icon: 'heart', color: '#9333EA' },
];

const netflix: RecurringExpense = {
  id: 4,
  description: 'Netflix',
  valueCents: 3990,
  categoryId: 1,
  categoryName: 'Mensalidades',
  icon: 'tag',
  color: '#6B7280',
  categoryArchived: 0,
  day: 31,
  startMonth: '2026-12',
  status: 'active',
  lastMonth: '2026-12',
};

type Element = Parameters<typeof fireEvent.press>[0];

async function press(element: Element) {
  await act(async () => {
    fireEvent.press(element);
    await Promise.resolve();
  });
}

async function type(element: Element, text: string) {
  await act(async () => {
    fireEvent.changeText(element, text);
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.mocked(getActiveCategories).mockResolvedValue(categories);
  jest.mocked(getLastCategoryId).mockResolvedValue(1);
  jest.mocked(applyRecurringExpenses).mockResolvedValue(0);
});

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe('Repetir todo mês no lançamento', () => {
  beforeEach(() => {
    const today = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const date = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    useLaunchDateStore.setState({ date, observedToday: date });
  });

  it('salva como mensalidade quando ligado e volta a desligar', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Mensalidades')).toBeTruthy());
    const { date } = useLaunchDateStore.getState();

    await type(screen.getByLabelText('Valor do gasto'), '39,90');
    await type(screen.getByLabelText('Descrição do gasto'), 'Netflix');
    await press(screen.getByLabelText('Repetir todo mês'));
    expect(screen.getByLabelText('Repetir todo mês').props.accessibilityState.checked).toBe(true);
    await press(screen.getByLabelText('Salvar gasto'));

    await waitFor(() =>
      expect(insertRecurringTransaction).toHaveBeenCalledWith(
        expect.anything(),
        3990,
        1,
        date,
        'Netflix',
      ),
    );
    expect(insertTransaction).not.toHaveBeenCalled();
    // Gasto do mês atual já é a ocorrência do mês: não há meses seguintes a lançar.
    expect(applyRecurringExpenses).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('Gasto salvo')).toBeTruthy());
    expect(screen.getByText(`Ele se repete todo dia ${Number(date.slice(8))}.`)).toBeTruthy();
    expect(screen.getByLabelText('Repetir todo mês').props.accessibilityState.checked).toBe(false);
  });

  it('gasto retroativo lança os meses seguintes, e uma falha nisso não vira erro de salvar', async () => {
    const { observedToday } = useLaunchDateStore.getState();
    const [year, month] = observedToday.split('-').map(Number);
    const previous =
      month === 1 ? `${year - 1}-12-10` : `${year}-${String(month - 1).padStart(2, '0')}-10`;
    useLaunchDateStore.setState({ date: previous, observedToday });
    jest.mocked(applyRecurringExpenses).mockRejectedValue(new Error('database is locked'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Mensalidades')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '110.00');
    await press(screen.getByLabelText('Repetir todo mês'));
    await press(screen.getByLabelText('Salvar gasto'));

    await waitFor(() =>
      expect(insertRecurringTransaction).toHaveBeenCalledWith(
        expect.anything(),
        11000,
        1,
        previous,
        '',
      ),
    );
    expect(applyRecurringExpenses).toHaveBeenCalledWith(
      expect.anything(),
      observedToday.slice(0, 7),
    );
    await waitFor(() => expect(screen.getByText('Gasto salvo')).toBeTruthy());
    expect(screen.getByText('Ele se repete todo dia 10.')).toBeTruthy();
    expect(screen.queryByText(/Não foi possível salvar/)).toBeNull();
    warn.mockRestore();
  });

  it('quando salvar falha, registra o erro real no log', async () => {
    jest
      .mocked(insertRecurringTransaction)
      .mockRejectedValue(new Error('FOREIGN KEY constraint failed'));
    clearErrorLog();
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Mensalidades')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '110.00');
    await press(screen.getByLabelText('Repetir todo mês'));
    await press(screen.getByLabelText('Salvar gasto'));

    await waitFor(() => expect(screen.getByText(/Não foi possível salvar/)).toBeTruthy());
    expect(screen.getByText(/FOREIGN KEY constraint failed/)).toBeTruthy();
    expect(useErrorLogStore.getState().entries[0]).toMatchObject({
      where: 'Novo gasto: salvar',
      message: 'FOREIGN KEY constraint failed',
    });
  });

  it('sem a opção, continua um gasto comum', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Mensalidades')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '12,00');
    await press(screen.getByLabelText('Salvar gasto'));

    await waitFor(() => expect(insertTransaction).toHaveBeenCalled());
    expect(insertRecurringTransaction).not.toHaveBeenCalled();
  });
});

describe('tela Mensalidades', () => {
  it('mostra o estado vazio com o caminho para criar', async () => {
    jest.mocked(getRecurringExpenses).mockResolvedValue([]);
    const screen = await render(<RecurringExpensesScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nenhuma mensalidade ainda')).toBeTruthy());
    expect(screen.getByLabelText('Lançar um gasto')).toBeTruthy();
  });

  it('lista ativas e pausadas com total mensal das ativas', async () => {
    jest
      .mocked(getRecurringExpenses)
      .mockResolvedValue([
        netflix,
        { ...netflix, id: 5, description: 'Jornal', valueCents: 1000, day: 2, status: 'paused' },
      ]);
    const screen = await render(<RecurringExpensesScreen />, { wrapper: WithToast });

    await waitFor(() => expect(screen.getByText('Netflix')).toBeTruthy());
    expect(screen.getByText('ATIVAS')).toBeTruthy();
    expect(screen.getByText('PAUSADAS')).toBeTruthy();
    expect(screen.getByText('Todo dia 31 (ou o último) · Mensalidades')).toBeTruthy();
    expect(screen.getByText('⏸ Pausada')).toBeTruthy();
    expect(screen.getByLabelText('Total das mensalidades ativas R$ 39,90')).toBeTruthy();
  });

  it('edita, pausa e encerra com segundo toque', async () => {
    jest.mocked(getRecurringExpenses).mockResolvedValue([netflix]);
    const screen = await render(<RecurringExpensesScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Netflix')).toBeTruthy());

    await press(screen.getByText('Netflix'));
    await type(screen.getByLabelText('Valor da mensalidade'), '44,90');
    await type(screen.getByLabelText('Dia do mês da mensalidade'), '15');
    await press(screen.getByLabelText('Categoria Lazer'));
    await press(screen.getByLabelText('Salvar mensalidade'));
    await waitFor(() =>
      expect(updateRecurringExpense).toHaveBeenCalledWith(expect.anything(), 4, {
        valueCents: 4490,
        categoryId: 2,
        day: 15,
        description: 'Netflix',
      }),
    );

    await press(screen.getByText('Netflix'));
    await press(screen.getByLabelText('Pausar Netflix'));
    await waitFor(() => expect(pauseRecurringExpense).toHaveBeenCalledWith(expect.anything(), 4));

    await press(screen.getByText('Netflix'));
    await press(screen.getByLabelText('Encerrar Netflix'));
    expect(endRecurringExpense).not.toHaveBeenCalled();
    await press(screen.getByLabelText('Confirmar encerrar Netflix'));
    await waitFor(() => expect(endRecurringExpense).toHaveBeenCalledWith(expect.anything(), 4));
  });

  it('não salva dia inválido', async () => {
    jest.mocked(getRecurringExpenses).mockResolvedValue([netflix]);
    const screen = await render(<RecurringExpensesScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Netflix')).toBeTruthy());

    await press(screen.getByText('Netflix'));
    await type(screen.getByLabelText('Dia do mês da mensalidade'), '32');
    await press(screen.getByLabelText('Salvar mensalidade'));

    await waitFor(() => expect(screen.getByText('O dia deve ser de 1 a 31.')).toBeTruthy());
    expect(updateRecurringExpense).not.toHaveBeenCalled();
  });
});
