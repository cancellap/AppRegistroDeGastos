import { act, cleanup, render } from '@testing-library/react-native';
import { useSQLiteContext } from 'expo-sqlite';

import SummaryScreen from '@/resumo';

describe('tela de resumo', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 9, 23, 12));
  });

  afterEach(() => cleanup());

  it('exibe total e mensagem em português quando o mês está vazio', async () => {
    const db = useSQLiteContext() as unknown as {
      getFirstAsync: jest.Mock;
      getAllAsync: jest.Mock;
    };
    db.getFirstAsync.mockResolvedValue({ totalCents: 0 });
    db.getAllAsync.mockResolvedValue([]);

    const screen = await render(<SummaryScreen />);
    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('R$ 0,00')).toBeTruthy();
    expect(screen.getByText('Nenhum gasto neste mês.')).toBeTruthy();
  });

  it('exibe o total e cada categoria, inclusive a arquivada', async () => {
    const db = useSQLiteContext() as unknown as {
      getFirstAsync: jest.Mock;
      getAllAsync: jest.Mock;
    };
    db.getFirstAsync.mockResolvedValue({ totalCents: 1235 });
    db.getAllAsync.mockResolvedValue([
      { categoryId: 1, categoryName: 'Alimentação', categoryArchived: 0, totalCents: 1000 },
      { categoryId: 2, categoryName: 'Antiga', categoryArchived: 1, totalCents: 235 },
    ]);

    const screen = await render(<SummaryScreen />);
    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve();
    });

    expect(screen.getByLabelText('Total R$ 12,35')).toBeTruthy();
    expect(screen.getByLabelText('Alimentação: R$ 10,00')).toBeTruthy();
    expect(screen.getByLabelText('Antiga (arquivada): R$ 2,35')).toBeTruthy();
  });

  it('exibe mensagem de erro quando o resumo não pode ser carregado', async () => {
    const db = useSQLiteContext() as unknown as {
      getFirstAsync: jest.Mock;
      getAllAsync: jest.Mock;
    };
    db.getFirstAsync.mockRejectedValue(new Error('falha'));

    const screen = await render(<SummaryScreen />);
    await act(async () => {
      jest.runAllTimers();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Não foi possível carregar o resumo do mês. Tente novamente.',
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });
});
