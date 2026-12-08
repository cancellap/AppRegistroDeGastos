import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import ExpensesScreen from '@/explore';
import {
  deleteTransaction,
  getActiveCategories,
  getTransactions,
  getTransactionsForMonth,
  updateTransaction,
} from '@/../src/db';

let mockFocusEffect: (() => void | (() => void)) | undefined;
let mockFocusCleanup: (() => void) | undefined;

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => {
      mockFocusEffect = effect;
      mockFocusCleanup = effect() ?? undefined;
      return () => mockFocusCleanup?.();
    }, [effect]);
  },
}));

jest.mock('@/../src/db', () => ({
  getTransactions: jest.fn(),
  getTransactionsForMonth: jest.fn(),
  getActiveCategories: jest.fn(),
  updateTransaction: jest.fn(),
  deleteTransaction: jest.fn(),
}));

const transaction = {
  id: 8,
  valueCents: 1234,
  date: '2026-10-23',
  categoryId: 1,
  categoryName: 'Alimentação',
  categoryArchived: 0,
};

describe('aba Gastos', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffect = undefined;
    mockFocusCleanup = undefined;
    jest.mocked(getTransactions).mockResolvedValue([transaction]);
    jest.mocked(getActiveCategories).mockResolvedValue([
      { id: 1, name: 'Alimentação', icon: 'fork.knife', color: '#EA580C' },
    ]);
    jest.mocked(updateTransaction).mockResolvedValue(undefined);
    jest.mocked(deleteTransaction).mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  async function renderLoaded() {
    const result = await render(<ExpensesScreen />);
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
    const renderedText = JSON.stringify(screen.toJSON());

    expect(renderedText.indexOf('23/10/2026')).toBeLessThan(
      renderedText.indexOf('22/10/2026'),
    );
    expect(renderedText.indexOf('22/10/2026')).toBeLessThan(
      renderedText.indexOf('30/09/2026'),
    );
    expect(renderedText.indexOf('R$ 12,34')).toBeLessThan(
      renderedText.indexOf('R$ 5,00'),
    );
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
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Data do gasto em edição'), '2027-02-28');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });

    expect(updateTransaction).toHaveBeenCalledWith(
      expect.anything(), 8, 1234, 1, '2027-02-28',
    );
  });

  it('usa teclado decimal no valor da edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });

    expect(screen.getByLabelText('Valor do gasto em edição')).toHaveProp(
      'keyboardType',
      'decimal-pad',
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
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Data do gasto em edição'), '2028-02-29');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Categoria Transporte'));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
      await Promise.resolve();
    });

    expect(updateTransaction).toHaveBeenCalledWith(
      expect.anything(), 8, 4321, 2, '2028-02-29',
    );
  });

  it('rejeita valor decimal com mais de duas casas na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '20,501');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /^Digite um valor válido, como 12,34\.$/,
    );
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

  it('rejeita valor negativo na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Valor do gasto em edição'), '-1,00');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/^Digite um valor válido, como 12,34\.$/);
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

  it('rejeita data com formato inválido na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Data do gasto em edição'), '28/02/2028');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Digite a data no formato AAAA-MM-DD.');
  });

  it('rejeita data inexistente na edição', async () => {
    const screen = await renderLoaded();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Editar gasto de R$ 12,34'));
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Data do gasto em edição'), '2028-02-30');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar edição'));
    });

    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Digite a data no formato AAAA-MM-DD.');
  });

  it('confirma a exclusão e persiste o id escolhido', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderLoaded();

    fireEvent.press(screen.getByLabelText('Excluir gasto de R$ 12,34'));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => {
      buttons.find((button) => button.text === 'Excluir')?.onPress?.();
      await Promise.resolve();
    });

    expect(deleteTransaction).toHaveBeenCalledWith(expect.anything(), 8);
  });

  it('cancela a exclusão sem persistir nenhuma remoção', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await renderLoaded();

    fireEvent.press(screen.getByLabelText('Excluir gasto de R$ 12,34'));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === 'Cancelar')?.onPress?.();

    expect(deleteTransaction).not.toHaveBeenCalled();
  });
});
