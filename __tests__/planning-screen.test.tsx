import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import PlanningScreen from '@/planejamento';
import {
  copyPlanFromPreviousMonth,
  getCategories,
  getMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
} from '@/../src/db';
import { WithToast } from '../test-utils/with-toast';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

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
  copyPlanFromPreviousMonth: jest.fn(),
  getCategories: jest.fn(),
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
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 3, name: 'Moradia', icon: 'house', color: '#16A34A', archivedAt: null },
      ]);
    jest.mocked(updateMonthlyIncome).mockResolvedValue(undefined);
    jest.mocked(setMonthlyBudget).mockResolvedValue(undefined);
  });

  afterEach(cleanup);

  it('carrega e salva renda e planejados do mês usando as APIs de dados', async () => {
    const screen = await render(<PlanningScreen />, { wrapper: WithToast });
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
    await waitFor(() => expect(screen.getByText('Planejamento salvo')).toBeTruthy());
  });

  it('mostra categoria arquivada que ainda tem planejado no mês, para poder zerar', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 3, name: 'Moradia', icon: 'house', color: '#16A34A', archivedAt: null },
      { id: 4, name: 'Academia', icon: 'tag', color: '#6B7280', archivedAt: '2026-12-01' },
      { id: 5, name: 'Antiga', icon: 'tag', color: '#6B7280', archivedAt: '2026-12-01' },
    ]);
    jest.mocked(getMonth).mockResolvedValue({
      month: '2027-02',
      incomeCents: 500000,
      budgets: [
        { categoryId: 3, plannedCents: 25000 },
        { categoryId: 4, plannedCents: 9000 },
      ],
    });
    const screen = await render(<PlanningScreen />, { wrapper: WithToast });

    await waitFor(() => expect(screen.getByText('Academia (arquivada)')).toBeTruthy());
    expect(screen.queryByText(/Antiga/)).toBeNull();
    expect(screen.getByText('Fevereiro de 2027')).toBeTruthy();
  });

  it('copia renda e planejado do mês anterior pelo atalho', async () => {
    jest.mocked(copyPlanFromPreviousMonth).mockResolvedValue('2027-01');
    const screen = await render(<PlanningScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Renda mensal')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Copiar renda e planejado do mês anterior'));
      await Promise.resolve();
    });

    expect(copyPlanFromPreviousMonth).toHaveBeenCalledWith(expect.anything(), '2027-02');
    await waitFor(() => {
      expect(screen.getByText('Renda e planejado copiados de janeiro de 2027')).toBeTruthy();
    });
  });
});
