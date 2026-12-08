import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import PlanningScreen from '@/planejamento';
import {
  getActiveCategories,
  getMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
} from '@/../src/db';

jest.mock('expo-router', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  return {
    useLocalSearchParams: () => ({ month: '2027-02' }),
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

jest.mock('@/../src/db', () => ({
  getActiveCategories: jest.fn(),
  getMonth: jest.fn(),
  getOrCreateMonth: jest.fn(),
  setMonthlyBudget: jest.fn(),
  updateMonthlyIncome: jest.fn(),
}));

describe('ajuste de planejamento mensal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getMonth).mockResolvedValue({
      month: '2027-02',
      incomeCents: 500000,
      budgets: [{ categoryId: 3, plannedCents: 25000 }],
    });
    jest.mocked(getActiveCategories).mockResolvedValue([
      { id: 3, name: 'Moradia', icon: 'house', color: '#16A34A' },
    ]);
    jest.mocked(updateMonthlyIncome).mockResolvedValue(undefined);
    jest.mocked(setMonthlyBudget).mockResolvedValue(undefined);
  });

  afterEach(cleanup);

  it('carrega e salva renda e planejados do mês usando as APIs de dados', async () => {
    const screen = await render(<PlanningScreen />);
    await waitFor(() => expect(screen.getByLabelText('Renda mensal')).toBeTruthy());

    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Renda mensal'), '6200,00');
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Planejado para Moradia'), '800,00');
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Salvar planejamento'));
      await Promise.resolve();
    });

    expect(updateMonthlyIncome).toHaveBeenCalledWith(expect.anything(), '2027-02', 620000);
    expect(setMonthlyBudget).toHaveBeenCalledWith(expect.anything(), '2027-02', 3, 80000);
    await waitFor(() => expect(screen.getByText('Planejamento salvo.')).toBeTruthy());
  });
});
