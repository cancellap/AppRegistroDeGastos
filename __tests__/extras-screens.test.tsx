import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import ExpensesScreen from '@/app/explore';
import ChartsScreen from '@/app/graficos';
import ReminderScreen from '@/app/lembrete';
import {
  getActiveCategories,
  getCategories,
  getMonthlyReport,
  getSpendingHistory,
  getTransactions,
  getTransactionsForMonth,
} from '@/db';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));
jest.mock('@expo/ui/community/datetime-picker', () => ({ DateTimePicker: () => null }));

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, setParams: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => effect(), [effect]);
  },
}));

jest.mock('@/db', () => ({
  getActiveCategories: jest.fn(),
  getCategories: jest.fn(),
  getDescriptionSuggestions: jest.fn(),
  getMonthlyReport: jest.fn(),
  getSpendingHistory: jest.fn(),
  getTransactions: jest.fn(),
  getTransactionsForMonth: jest.fn(),
  updateTransaction: jest.fn(),
  deleteTransaction: jest.fn(),
}));

const mockNotifications = Notifications as unknown as {
  __reset: (options?: { granted?: boolean }) => void;
};

function tx(
  id: number,
  valueCents: number,
  date: string,
  description: string | null,
  categoryName: string,
) {
  return {
    id,
    valueCents,
    date,
    description,
    categoryId: id,
    categoryName,
    categoryArchived: false,
  };
}

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  mockParams = {};
});

describe('busca nos gastos', () => {
  it('procura em todos os meses a partir da tela de um mês', async () => {
    mockParams = { month: '2026-12' };
    jest.mocked(getActiveCategories).mockResolvedValue([]);
    jest
      .mocked(getTransactionsForMonth)
      .mockResolvedValue([tx(1, 990, '2026-12-03', 'Padaria', 'Mercado')]);
    jest
      .mocked(getTransactions)
      .mockResolvedValue([
        tx(1, 990, '2026-12-03', 'Padaria', 'Mercado'),
        tx(2, 18900, '2026-08-11', 'Farmácia São João', 'Saúde'),
        tx(3, 4500, '2026-07-02', 'Remédio', 'Farmácia'),
      ]);
    const screen = await render(<ExpensesScreen />);
    await waitFor(() => expect(screen.getByText('Padaria')).toBeTruthy());

    await fireEvent.changeText(
      screen.getByLabelText('Buscar gastos em todos os meses'),
      'farmacia',
    );

    await waitFor(() =>
      expect(screen.getByText(/^2 gastos em todos os meses · R\$\s234,00$/)).toBeTruthy(),
    );
    expect(screen.getByText('Farmácia São João')).toBeTruthy();
    expect(screen.getByText('Remédio')).toBeTruthy();
    expect(screen.queryByText('Padaria')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Limpar busca'));
    expect(screen.getByText('Padaria')).toBeTruthy();
  });
});

describe('gráficos', () => {
  it('mostra a rosca do mês com percentuais e a comparação com o mês anterior', async () => {
    mockParams = { month: '2026-12' };
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Mercado', icon: 'cart', color: '#16A34A', archivedAt: null },
      { id: 2, name: 'Lazer', icon: 'gift', color: '#EA580C', archivedAt: null },
    ]);
    jest.mocked(getMonthlyReport).mockResolvedValue({
      month: '2026-12',
      totalCents: 100000,
      categories: [
        { categoryId: 1, categoryName: 'Mercado', categoryArchived: false, totalCents: 75000 },
        { categoryId: 2, categoryName: 'Lazer', categoryArchived: false, totalCents: 25000 },
      ],
    });
    jest.mocked(getSpendingHistory).mockResolvedValue([
      { month: '2026-07', spentCents: 0 },
      { month: '2026-08', spentCents: 0 },
      { month: '2026-09', spentCents: 0 },
      { month: '2026-10', spentCents: 0 },
      { month: '2026-11', spentCents: 80000 },
      { month: '2026-12', spentCents: 100000 },
    ]);
    const screen = await render(<ChartsScreen />);

    await waitFor(() => expect(screen.getByText('Para onde foi o dinheiro')).toBeTruthy());
    expect(screen.getByText('75%')).toBeTruthy();
    expect(screen.getByText('25%')).toBeTruthy();
    expect(screen.getByText('+25%')).toBeTruthy();
    expect(getSpendingHistory).toHaveBeenCalledWith(expect.anything(), '2026-12', 6);

    await fireEvent.press(screen.getByLabelText(/^Mercado: .*Ver gastos$/));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/explore',
      params: { month: '2026-12', categoryId: '1' },
    });
  });
});

describe('lembrete diário', () => {
  beforeEach(() => mockNotifications.__reset());

  it('liga às 21:00, troca o horário e desliga', async () => {
    const screen = await render(<ReminderScreen />);
    await waitFor(() => expect(screen.getByText('Desligado')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Lembrete diário'));
    await waitFor(() => expect(screen.getByText('Às 21:00')).toBeTruthy());
    expect(Notifications.scheduleNotificationAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        identifier: 'lembrete-diario',
        trigger: expect.objectContaining({ type: 'daily', hour: 21, minute: 0 }),
      }),
    );

    await fireEvent.press(screen.getByLabelText('Lembrar às 22 horas'));
    await fireEvent.press(screen.getByLabelText('E meia'));
    await waitFor(() => expect(screen.getByText('Às 22:30')).toBeTruthy());
    expect(await Notifications.getAllScheduledNotificationsAsync()).toHaveLength(1);

    await fireEvent.press(screen.getByLabelText('Lembrete diário'));
    await waitFor(() => expect(screen.getByText('Desligado')).toBeTruthy());
    expect(await Notifications.getAllScheduledNotificationsAsync()).toHaveLength(0);
  });

  it('sem permissão, avisa e continua desligado', async () => {
    mockNotifications.__reset({ granted: false });
    const screen = await render(<ReminderScreen />);
    await waitFor(() => expect(screen.getByText('Desligado')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Lembrete diário'));

    await waitFor(() => expect(screen.getByText(/Sem permissão para notificações/)).toBeTruthy());
    expect(screen.getByText('Desligado')).toBeTruthy();
  });
});
