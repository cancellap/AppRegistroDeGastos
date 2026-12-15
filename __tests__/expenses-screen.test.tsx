import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PanResponder } from 'react-native';

import ExpensesScreen from '@/app/explore';
import { localDateString, shiftDateString } from '@/domain/date';
import {
  deleteTransaction,
  getActiveCategories,
  getDescriptionSuggestions,
  getTransactions,
  getTransactionsForMonth,
  updateTransaction,
} from '@/db';
import { WithToast } from '../test-utils/with-toast';

let mockFocusEffect: (() => void | (() => void)) | undefined;
let mockFocusCleanup: (() => void) | undefined;

let mockPickedDate = new Date(2027, 1, 28, 12);
jest.mock('@expo/ui/community/datetime-picker', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  const MockDateTimePicker = ({
    onValueChange,
  }: {
    onValueChange: (event: unknown, date: Date) => void;
  }) =>
    React.createElement(Pressable, {
      accessibilityRole: 'button',
      accessibilityLabel: 'Calendário de datas',
      onPress: () => onValueChange({}, mockPickedDate),
    });
  return { __esModule: true, default: MockDateTimePicker, DateTimePicker: MockDateTimePicker };
});

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

const mockSetParams = jest.fn();
let mockParams: { month?: string; categoryId?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ setParams: mockSetParams }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => {
      mockFocusEffect = effect;
      mockFocusCleanup = effect() ?? undefined;
      return () => mockFocusCleanup?.();
    }, [effect]);
  },
}));

jest.mock('@/db', () => ({
  getTransactions: jest.fn(),
  getTransactionsForMonth: jest.fn(),
  getActiveCategories: jest.fn(),
  getDescriptionSuggestions: jest.fn(),
  updateTransaction: jest.fn(),
  deleteTransaction: jest.fn(),
}));

const transaction = {
  id: 8,
  valueCents: 1234,
  date: '2026-10-23',
  categoryId: 1,
  categoryName: 'Alimentação',
  categoryArchived: false,
  description: null,
};

describe('aba Gastos', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffect = undefined;
    mockFocusCleanup = undefined;
    mockParams = {};
    jest.mocked(getTransactions).mockResolvedValue([transaction]);
    jest
      .mocked(getActiveCategories)
      .mockResolvedValue([{ id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' }]);
    jest.mocked(updateTransaction).mockResolvedValue(undefined);
    jest.mocked(deleteTransaction).mockResolvedValue(undefined);
    jest.mocked(getDescriptionSuggestions).mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  async function renderLoaded() {
    const result = await render(<ExpensesScreen />, { wrapper: WithToast });
    await waitFor(() => {
      expect(result.getByText('Gastos')).toBeTruthy();
    });
    return result;
  }

  it('exibe o gasto agrupado pelo dia na aba Gastos', async () => {
    const screen = await renderLoaded();

    expect(screen.getByText('Gastos')).toBeTruthy();
    expect(screen.getByText('23/10/2026')).toBeTruthy();
    expect(screen.getByText('R$ 12,34')).toBeTruthy();
  });

  it('usa o nome da categoria na lista quando o gasto não tem descrição', async () => {
    const screen = await renderLoaded();

    expect(screen.getByText('Alimentação')).toBeTruthy();
  });

  it('recarrega ao voltar ao foco sem desmontar a tela', async () => {
    const screen = await renderLoaded();
    const newTransaction = {
      ...transaction,
      id: 9,
      valueCents: 2500,
      date: '2026-10-24',
    };

    jest.mocked(getTransactions).mockResolvedValue([transaction, newTransaction]);
    await act(async () => {
      mockFocusCleanup?.();
      mockFocusCleanup = mockFocusEffect?.() ?? undefined;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('24/10/2026')).toBeTruthy();
    expect(screen.getByText('R$ 25,00')).toBeTruthy();
    expect(getTransactions).toHaveBeenCalledTimes(2);
    expect(getActiveCategories).toHaveBeenCalledTimes(2);
  });

  it('agrupa vários gastos por data e mantém datas e gastos em ordem decrescente', async () => {
    jest.mocked(getTransactions).mockResolvedValue([
      { ...transaction, id: 8, valueCents: 1234, date: '2026-10-23' },
      { ...transaction, id: 7, valueCents: 500, date: '2026-10-23' },
      { ...transaction, id: 6, valueCents: 999, date: '2026-10-22' },
      { ...transaction, id: 5, valueCents: 1000, date: '2026-09-30' },
    ]);

    const screen = await renderLoaded();
    // Só o texto visível, na ordem da tela (sem as props da lista virtualizada).
    const renderedText = screen
      .getAllByText(/./)
      .map((node) => [node.props.children].flat().join(''))
      .join('|');

    expect(renderedText.indexOf('23/10/2026')).toBeLessThan(renderedText.indexOf('22/10/2026'));
    expect(renderedText.indexOf('22/10/2026')).toBeLessThan(renderedText.indexOf('30/09/2026'));
    expect(renderedText.indexOf('R$ 12,34')).toBeLessThan(renderedText.indexOf('R$ 5,00'));
    expect(screen.getAllByText('23/10/2026')).toHaveLength(1);
    expect(screen.getAllByText('R$ 12,34')).toHaveLength(1);
    expect(screen.getAllByText('R$ 5,00')).toHaveLength(1);
  });

  it('exibe estado vazio quando não há gastos', async () => {
    jest.mocked(getTransactions).mockResolvedValue([]);

    const screen = await renderLoaded();

    expect(screen.getByText('Nenhum gasto lançado ainda.')).toBeTruthy();
  });

  it('exibe estado de erro quando a consulta da aba falha', async () => {
    jest.mocked(getTransactions).mockRejectedValue(new Error('falha'));

    const screen = await renderLoaded();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar os gastos. Tente novamente.',
    );
  });

  it('salva a edição de 12,34 como 1234 centavos', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '12,34');
    });
    mockPickedDate = new Date(2027, 1, 28, 12);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Data do gasto em edição, 23/10/2026'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Calendário de datas'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });

    expect(updateTransaction).toHaveBeenCalledWith(expect.anything(), 8, 1234, 1, '2027-02-28', '');
  });

  it('usa teclado numérico no valor da edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });

    expect(screen.getByLabelText('Valor do gasto em edição')).toHaveProp(
      'keyboardType',
      'number-pad',
    );
  });

  it('salva a edição com a categoria alterada e os parâmetros persistidos', async () => {
    jest.mocked(getActiveCategories).mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
    ]);
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '43,21');
    });
    mockPickedDate = new Date(2028, 1, 29, 12);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Data do gasto em edição, 23/10/2026'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Calendário de datas'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Categoria Transporte'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });

    expect(updateTransaction).toHaveBeenCalledWith(expect.anything(), 8, 4321, 2, '2028-02-29', '');
  });

  it('preenche o valor da edição pela direita, como app de banco', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    const input = screen.getByLabelText('Valor do gasto em edição');
    expect(input.props.value).toBe('R$ 12,34');
    // Um dígito a mais entra pela direita: 12,34 → 123,45.
    await act(async () => {
      fireEvent.changeText(input, 'R$ 12,345');
    });
    expect(screen.getByLabelText('Valor do gasto em edição').props.value).toBe('R$ 123,45');
    // Apagar tira o último dígito.
    await act(async () => {
      fireEvent.changeText(input, 'R$ 123,4');
    });
    expect(screen.getByLabelText('Valor do gasto em edição').props.value).toBe('R$ 12,34');
  });

  it('rejeita valor vazio na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Digite um valor válido, como 12,34\.$/);
  });

  it('ignora sinal de menos no valor da edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '-1,00');
    });

    expect(screen.getByLabelText('Valor do gasto em edição').props.value).toBe('R$ 1,00');
  });

  it('rejeita valor inválido na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), 'abc');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Digite um valor válido, como 12,34\.$/);
  });

  it('rejeita valor zero na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '0,00');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Digite um valor válido, como 12,34\.$/);
  });

  it('troca a data da edição para Ontem sem digitar', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Data do gasto em edição: Ontem'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });

    expect(updateTransaction).toHaveBeenCalledWith(
      expect.anything(),
      8,
      1234,
      1,
      shiftDateString(localDateString(), -1),
      '',
    );
  });

  it('oferece desfazer e adia a exclusão do gasto', async () => {
    const screen = await renderLoaded();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Excluir gasto de R$ 12,34'));
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Desfazer exclusão do gasto')).toBeTruthy();
    });
    expect(screen.getByLabelText('Desfazer exclusão do gasto')).toBeTruthy();
    expect(screen.queryByText('R$ 12,34')).toBeNull();
    expect(deleteTransaction).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Desfazer exclusão do gasto'));
    });

    expect(screen.getByText('R$ 12,34')).toBeTruthy();
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it('exclui por gesto de deslizar e oferece desfazer', async () => {
    const panResponderSpy = jest.spyOn(PanResponder, 'create');
    const screen = await renderLoaded();
    const config = panResponderSpy.mock.calls
      .map(([responderConfig]) => responderConfig)
      .find((responderConfig) => responderConfig.onPanResponderRelease);

    expect(config).toBeDefined();
    expect(config?.onMoveShouldSetPanResponder?.({} as never, { dx: -40, dy: 2 } as never)).toBe(
      true,
    );
    expect(config?.onMoveShouldSetPanResponder?.({} as never, { dx: -40, dy: 50 } as never)).toBe(
      false,
    );
    await act(async () => {
      config?.onPanResponderRelease?.({} as never, { dx: -65, dy: 0 } as never);
    });

    expect(screen.getByLabelText('Desfazer exclusão do gasto')).toBeTruthy();
    expect(screen.queryByText('R$ 12,34')).toBeNull();
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it('exclui o gasto ao expirar o tempo de desfazer', async () => {
    jest.useFakeTimers();
    const screen = await renderLoaded();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Excluir gasto de R$ 12,34'));
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Desfazer exclusão do gasto')).toBeTruthy();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
      await Promise.resolve();
    });

    expect(deleteTransaction).toHaveBeenCalledWith(expect.anything(), 8);
    // O aviso sai com uma animação curta.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    expect(screen.queryByLabelText('Desfazer exclusão do gasto')).toBeNull();
  });

  it('mostra descrição na lista, permite editar e limpar', async () => {
    jest.mocked(getTransactions).mockResolvedValue([{ ...transaction, description: 'Uber' }]);
    const screen = await renderLoaded();
    expect(screen.getByText('Uber')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Descrição do gasto em edição')).toBeTruthy();
    });
    expect(screen.getByLabelText('Descrição do gasto em edição')).toHaveProp('value', 'Uber');
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Descrição do gasto em edição'), '');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });
    expect(updateTransaction).toHaveBeenCalledWith(expect.anything(), 8, 1234, 1, '2026-10-23', '');
  });

  it('sugere descrição e troca para a categoria usada recentemente', async () => {
    jest.mocked(getActiveCategories).mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
    ]);
    jest.mocked(getDescriptionSuggestions).mockResolvedValue([
      {
        description: 'uber',
        categoryId: 2,
        categoryName: 'Transporte',
      },
    ]);
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Descrição do gasto em edição')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Descrição do gasto em edição'), 'ub');
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Usar descrição uber, categoria Transporte')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Usar descrição uber, categoria Transporte'));
    });
    expect(screen.getByLabelText('Descrição do gasto em edição')).toHaveProp('value', 'uber');
    expect(screen.getByLabelText('Categoria Transporte')).toHaveProp('accessibilityState', {
      selected: true,
    });
  });

  it('mostra o mês e o filtro de categoria, com atalho para ver todas', async () => {
    mockParams = { month: '2026-10', categoryId: '2' };
    jest.mocked(getTransactionsForMonth).mockResolvedValue([transaction]);
    jest.mocked(getActiveCategories).mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
      { id: 2, name: 'Transporte', icon: 'car', color: '#2563EB' },
    ]);
    const screen = await renderLoaded();

    await waitFor(() => expect(screen.getByText('Outubro de 2026')).toBeTruthy());
    expect(screen.getByText('Categoria: Transporte')).toBeTruthy();
    expect(screen.getByText('Nenhum gasto desta categoria no período.')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Mostrar todas as categorias'));
    expect(mockSetParams).toHaveBeenCalledWith({ categoryId: undefined });
  });

  it('confirma a exclusão pendente ao sair da tela', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Excluir gasto de R$ 12,34'));
    });
    expect(deleteTransaction).not.toHaveBeenCalled();

    await act(async () => {
      screen.unmount();
    });

    expect(deleteTransaction).toHaveBeenCalledWith(expect.anything(), 8);
  });
});
