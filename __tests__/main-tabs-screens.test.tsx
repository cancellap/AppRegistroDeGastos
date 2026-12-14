import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import InvestmentsScreen from '@/(tabs)/investimentos';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('telas das abas principais', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['Investimentos', InvestmentsScreen],
  ])('mostra %s e mantém o atalho para lançar gasto', async (title, Screen) => {
    const screen = await render(<Screen />);

    expect(screen.getByText(title)).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Adicionar gasto'));
    expect(mockPush).toHaveBeenCalledWith('/lancamento');
  });
});
