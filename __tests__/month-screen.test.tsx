import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import MonthScreen from '@/(tabs)/index';
import {
  getMonth,
  getOrCreateMonth,
  getTransactionsForMonth,
} from '@/../src/db';

const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      mockReact.useEffect(() => effect(), [effect]);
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

jest.mock('@expo/ui/community/datetime-picker', () => {
  const MockPressable = jest.requireActual<typeof import('react-native')>('react-native').Pressable;
  const MockDateTimePicker = ({ onValueChange }: { onValueChange: (_event: unknown, date: Date) => void }) => (
    <MockPressable
      accessibilityRole="button"
      accessibilityLabel="Escolher fevereiro de 2027"
      onPress={() => onValueChange({}, new Date(2027, 1, 1, 12))}
    />
  );
  return {
    __esModule: true,
    default: MockDateTimePicker,
    DateTimePicker: MockDateTimePicker,
  };
});

jest.mock('@/../src/domain/date', () => ({
  localDateString: () => '2027-01-15',
  formatDateForDisplay: (date: string) => date,
}));

jest.mock('@/../src/domain/money', () => ({
  formatCents: (cents: number) => `R$ ${cents}`,
}));

jest.mock('@/../src/db', () => ({
  getMonth: jest.fn(),
  getOrCreateMonth: jest.fn(),
  getTransactionsForMonth: jest.fn(),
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
    jest.mocked(getTransactionsForMonth).mockResolvedValue([]);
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

    await waitFor(() => expect(getOrCreateMonth).toHaveBeenCalledWith(expect.anything(), '2027-01'));
    expect(getTransactionsForMonth).toHaveBeenCalledWith(expect.anything(), '2027-01');
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.getByText('R$ 500000')).toBeTruthy();
    expect(screen.getByText('Nenhum gasto neste mês.')).toBeTruthy();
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
    await waitFor(() => expect(screen.getByLabelText('Selecionar mês, janeiro de 2027')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Selecionar mês, janeiro de 2027'));
    });
    expect(screen.getByLabelText('Escolher fevereiro de 2027')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Escolher fevereiro de 2027'));
    });

    await waitFor(() => expect(getTransactionsForMonth).toHaveBeenCalledWith(expect.anything(), '2027-02'));
    expect(screen.getByLabelText('Selecionar mês, fevereiro de 2027')).toBeTruthy();
  });

  it('avisa quando há dados copiados e oferece atalho para ajustar', async () => {
    jest.mocked(getMonth).mockResolvedValueOnce(null);
    jest.mocked(getOrCreateMonth).mockResolvedValueOnce(plan);
    const screen = await renderScreen();

    await waitFor(() => {
      expect(screen.getByText('Mês novo: confira a renda e os planejados herdados, se houver.')).toBeTruthy();
    });
    fireEvent.press(screen.getByLabelText('Ajustar renda e planejados'));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/planejamento',
      params: { month: '2027-01' },
    });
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
    expect(mockPush).toHaveBeenCalledWith('/lancamento');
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
