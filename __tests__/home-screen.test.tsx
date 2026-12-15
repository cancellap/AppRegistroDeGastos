import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import HomeScreen from '@/lancamento';
import { useLaunchDateStore } from '@/../src/stores/launch-date';
import { successHaptic } from '@/../src/feedback/haptics';
import { WithToast } from '../test-utils/with-toast';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

jest.mock('@expo/ui/community/datetime-picker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockDateTimePicker = ({
    onValueChange,
  }: {
    onValueChange: (event: unknown, date: Date) => void;
  }) =>
    React.createElement(
      Pressable,
      {
        accessibilityRole: 'button',
        accessibilityLabel: 'Calendário de datas',
        onPress: () => onValueChange({}, new Date(2026, 9, 22)),
      },
      React.createElement(Text, null, 'Calendário'),
    );

  return {
    __esModule: true,
    default: MockDateTimePicker,
    DateTimePicker: MockDateTimePicker,
  };
});

jest.mock('@/../src/feedback/haptics', () => ({
  successHaptic: jest.fn(),
  errorHaptic: jest.fn(),
}));

let mockSearchParams: { month?: string; categoria?: string } = {};
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
  useLocalSearchParams: () => mockSearchParams,
}));

describe('tela inicial', () => {
  beforeEach(() => {
    mockSearchParams = {};
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 23, 23, 59));
    useLaunchDateStore.setState({
      date: '2026-10-23',
      observedToday: '2026-10-23',
    });
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };
    db.runAsync.mockClear();
    const queries = useSQLiteContext() as unknown as { getAllAsync: jest.Mock };
    queries.getAllAsync.mockReset();
    queries.getAllAsync.mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
    ]);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  async function renderLoaded() {
    const screen = await render(<HomeScreen />, { wrapper: WithToast });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByLabelText('Valor do gasto')).toBeTruthy());
    return screen;
  }

  it('renderiza a tela inicial do aplicativo', async () => {
    const renderResult = await renderLoaded();

    expect(renderResult).toBeDefined();
  });

  it('marca a categoria vinda do widget ou do atalho do ícone', async () => {
    mockSearchParams = { categoria: '2' };
    const screen = await renderLoaded();

    expect(screen.getByLabelText('Categoria Transporte')).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByLabelText('Categoria Alimentação')).toHaveProp('accessibilityState', {
      selected: false,
    });
  });

  it('ignora categoria do link que não está ativa', async () => {
    mockSearchParams = { categoria: '99' };
    const screen = await renderLoaded();

    expect(screen.getByLabelText('Categoria Alimentação')).toHaveProp('accessibilityState', {
      selected: true,
    });
  });

  it('exibe valor categoria e data em português brasileiro', async () => {
    const screen = await renderLoaded();

    expect(screen.getByLabelText('Valor do gasto')).toHaveProp('keyboardType', 'number-pad');
    expect(screen.getByText('Valor')).toBeTruthy();
    expect(screen.getByText('Categoria')).toBeTruthy();
    expect(screen.getByText('Data')).toBeTruthy();
    expect(screen.getByLabelText('Usar Hoje')).toBeTruthy();
    expect(screen.getByLabelText('Usar Ontem')).toBeTruthy();
    expect(screen.getByLabelText('Abrir calendário. Data 23/10/2026')).toBeTruthy();
  });

  it('abre o calendário e salva a data de ontem sem conversão UTC', async () => {
    const screen = await renderLoaded();
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };

    expect(screen.queryByLabelText('Calendário de datas')).toBeNull();
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Abrir calendário. Data 23/10/2026'));
    });
    expect(screen.getByLabelText('Calendário de datas')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Calendário de datas'));
    });
    expect(screen.getByLabelText('Abrir calendário. Data 22/10/2026')).toBeTruthy();

    await act(async () => {
      await fireEvent.changeText(screen.getByLabelText('Valor do gasto'), '12,34');
      await Promise.resolve();
    });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Salvar gasto'));
      await Promise.resolve();
    });

    expect(db.runAsync).toHaveBeenCalledWith(
      'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
      1234,
      1,
      '2026-10-22',
      null,
    );
  });

  it('salva 12,34 com a categoria selecionada e prepara o formulário novamente', async () => {
    const screen = await renderLoaded();
    const input = screen.getByLabelText('Valor do gasto');
    const category = screen.getByLabelText('Categoria Transporte');
    const saveButton = screen.getByLabelText('Salvar gasto');
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };

    expect(screen.getByLabelText('Categoria Alimentação')).toHaveProp('accessibilityState', {
      selected: true,
    });
    await act(async () => {
      await fireEvent.press(category);
      await Promise.resolve();
    });
    expect(category).toHaveProp('accessibilityState', { selected: true });
    await act(async () => {
      await fireEvent.changeText(input, '12,34');
      await Promise.resolve();
    });
    await act(async () => {
      await fireEvent.press(saveButton);
      await Promise.resolve();
    });

    expect(db.runAsync).toHaveBeenCalledWith(
      'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
      1234,
      2,
      '2026-10-23',
      null,
    );
    expect(screen.getByText('Gasto salvo')).toBeTruthy();
    expect(input).toHaveProp('value', '');
  });

  it('ao salvar vibra e avisa quando a categoria passa de 80% do planejado', async () => {
    jest.mocked(successHaptic).mockClear();
    const db = useSQLiteContext() as unknown as { getFirstAsync: jest.Mock };
    const original = db.getFirstAsync.getMockImplementation();
    db.getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM monthly_budgets')) return { plannedCents: 10000 };
      if (sql.includes('COALESCE(SUM(value_cents), 0) AS spentCents')) return { spentCents: 8500 };
      return original ? original(sql) : null;
    });
    const screen = await renderLoaded();
    await act(async () => {
      await fireEvent.changeText(screen.getByLabelText('Valor do gasto'), '12,34');
      await Promise.resolve();
    });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Salvar gasto'));
    });

    await waitFor(() => expect(screen.getByText('Gasto salvo')).toBeTruthy());
    expect(successHaptic).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Alimentação já usou 85% do planejado.')).toBeTruthy();
    db.getFirstAsync.mockImplementation(original);
  });

  it('aberto a partir de um mês passado, começa naquele mês', async () => {
    mockSearchParams = { month: '2026-09' };
    await renderLoaded();

    expect(useLaunchDateStore.getState().date).toBe('2026-09-23');
  });

  it('aberto a partir do mês atual, mantém a data escolhida', async () => {
    useLaunchDateStore.setState({ date: '2026-10-22' });
    mockSearchParams = { month: '2026-10' };
    await renderLoaded();

    expect(useLaunchDateStore.getState().date).toBe('2026-10-22');
  });

  it('mantém Ontem em dois lançamentos seguidos e volta a Hoje depois de mudar o dia', async () => {
    const screen = await renderLoaded();
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Usar Ontem'));
    });
    for (const value of ['1,00', '2,00']) {
      await act(async () => {
        fireEvent.changeText(screen.getByLabelText('Valor do gasto'), value);
      });
      await act(async () => {
        fireEvent.press(screen.getByLabelText('Salvar gasto'));
        await Promise.resolve();
      });
    }

    expect(db.runAsync.mock.calls.slice(-2).map((call) => call[3])).toEqual([
      '2026-10-22',
      '2026-10-22',
    ]);

    expect(useLaunchDateStore.getState().date).toBe('2026-10-22');
  });

  it('destaca a data selecionada quando não é Hoje', async () => {
    const screen = await renderLoaded();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Usar Ontem'));
    });

    expect(screen.getByLabelText('Usar Ontem')).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByLabelText('Abrir calendário. Data 22/10/2026')).toHaveProp(
      'accessibilityState',
      { selected: false },
    );
    expect(screen.getByText('22/10/2026 · Data diferente de hoje')).toBeTruthy();
  });

  it('retorna para Hoje ao voltar ao primeiro plano em outro dia', async () => {
    let onAppStateChange: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, handler) => {
      onAppStateChange = handler as (state: string) => void;
      return { remove: jest.fn() } as never;
    });
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Usar Ontem'));
    });

    jest.setSystemTime(new Date(2026, 9, 24, 0, 1));
    await act(async () => {
      onAppStateChange?.('active');
    });

    expect(screen.getByLabelText('Usar Hoje')).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByText('24/10/2026')).toBeTruthy();
    expect(useLaunchDateStore.getState().date).toBe('2026-10-24');
  });

  it('selecionar sugestão preenche descrição e troca para a categoria sugerida', async () => {
    const db = useSQLiteContext() as unknown as {
      getAllAsync: jest.Mock;
      runAsync: jest.Mock;
    };
    db.getAllAsync.mockImplementation(async (sql: string) =>
      sql.includes('lower(t.description)')
        ? [{ description: 'uber', categoryId: 2, categoryName: 'Transporte' }]
        : [
            { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
            { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
          ],
    );
    const screen = await renderLoaded();

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Descrição do gasto'), 'ub');
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Usar descrição uber, categoria Transporte')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Usar descrição uber, categoria Transporte'));
    });
    expect(screen.getByLabelText('Descrição do gasto')).toHaveProp('value', 'uber');
    expect(screen.getByLabelText('Categoria Transporte')).toHaveProp('accessibilityState', {
      selected: true,
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Categoria Alimentação'));
    });
    expect(screen.getByLabelText('Categoria Alimentação')).toHaveProp('accessibilityState', {
      selected: true,
    });

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto'), '12,34');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar gasto'));
      await Promise.resolve();
    });
    expect(db.runAsync).toHaveBeenCalledWith(
      'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
      1234,
      1,
      '2026-10-23',
      'uber',
    );
  });

  it.each(['', '-1,00', '0,00', 'abc', '12,345'])(
    'não salva valor inválido no lançamento: %s',
    async (value) => {
      const screen = await renderLoaded();
      const input = screen.getByLabelText('Valor do gasto');

      await act(async () => {
        await fireEvent.changeText(input, value);
        await fireEvent.press(screen.getByLabelText('Salvar gasto'));
        await Promise.resolve();
      });

      const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };
      expect(db.runAsync).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(/^Digite um valor válido, como 12,34\.$/);
    },
  );

  it('fecha as sugestões ao escolher uma e não as mostra de novo depois de salvar', async () => {
    const db = useSQLiteContext() as unknown as { getAllAsync: jest.Mock };
    db.getAllAsync.mockImplementation(async (sql: string) =>
      sql.includes('lower(t.description)')
        ? [{ description: 'uber', categoryId: 2, categoryName: 'Transporte' }]
        : [
            { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
            { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
          ],
    );
    const screen = await renderLoaded();
    const suggestion = 'Usar descrição uber, categoria Transporte';

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Descrição do gasto'), 'ub');
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByLabelText(suggestion)).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByLabelText(suggestion));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByLabelText(suggestion)).toBeNull();

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Descrição do gasto'), 'ube');
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByLabelText(suggestion)).toBeTruthy());
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto'), '10,00');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar gasto'));
      await Promise.resolve();
    });
    expect(screen.queryByLabelText(suggestion)).toBeNull();
  });
});
