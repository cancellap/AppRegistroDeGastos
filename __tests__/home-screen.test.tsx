import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { useSQLiteContext } from 'expo-sqlite';

import HomeScreen from '@/lancamento';

jest.mock('@expo/ui/community/datetime-picker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockDateTimePicker = ({ onValueChange }: { onValueChange: (event: unknown, date: Date) => void }) =>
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

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
}));

describe('tela inicial', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 23, 23, 59));
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };
    db.runAsync.mockClear();
    const queries = useSQLiteContext() as unknown as { getAllAsync: jest.Mock };
    queries.getAllAsync.mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
    ]);
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  async function renderLoaded() {
    const screen = await render(<HomeScreen />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    return screen;
  }

  it('renderiza a tela inicial do aplicativo', async () => {
    const renderResult = await renderLoaded();

    expect(renderResult).toBeDefined();
  });

  it('exibe valor categoria e data em português brasileiro', async () => {
    const screen = await renderLoaded();

    expect(screen.getByLabelText('Valor do gasto')).toHaveProp('keyboardType', 'decimal-pad');
    expect(screen.getByText('Valor')).toBeTruthy();
    expect(screen.getByText('Categoria')).toBeTruthy();
    expect(screen.getByText('Data')).toBeTruthy();
    expect(screen.getByLabelText('Data 23/10/2026')).toBeTruthy();
  });

  it('abre o calendário e salva a data de ontem sem conversão UTC', async () => {
    const screen = await renderLoaded();
    const db = useSQLiteContext() as unknown as { runAsync: jest.Mock };

    expect(screen.queryByLabelText('Calendário de datas')).toBeNull();
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Data 23/10/2026'));
    });
    expect(screen.getByLabelText('Calendário de datas')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Calendário de datas'));
    });
    expect(screen.getByLabelText('Data 22/10/2026')).toBeTruthy();

    await act(async () => {
      await fireEvent.changeText(screen.getByLabelText('Valor do gasto'), '12,34');
      await Promise.resolve();
    });
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Salvar gasto'));
      await Promise.resolve();
    });

    expect(db.runAsync).toHaveBeenCalledWith(
      'INSERT INTO transactions (value_cents, category_id, date) VALUES (?, ?, ?)',
      1234,
      1,
      '2026-10-22',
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
      'INSERT INTO transactions (value_cents, category_id, date) VALUES (?, ?, ?)',
      1234,
      2,
      '2026-10-23',
    );
    expect(screen.getByText('Gasto salvo')).toBeTruthy();
    expect(input).toHaveProp('value', '');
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
      expect(screen.getByRole('alert')).toHaveTextContent(
        /^Digite um valor válido, como 12,34\.$/,
      );
    },
  );

});