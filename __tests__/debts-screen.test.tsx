import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import PendingScreen from '@/app/(tabs)/pendencias';
import {
  deleteDebt,
  getDebtPeople,
  getDebts,
  insertDebt,
  reopenDebt,
  settleDebt,
  updateDebt,
  type Debt,
} from '@/db';
import { WithToast } from '../test-utils/with-toast';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => effect(), [effect]);
  },
  useRouter: () => ({ push: mockPush }),
}));
jest.mock('@/db', () => ({
  deleteDebt: jest.fn(),
  getDebtPeople: jest.fn(),
  getDebts: jest.fn(),
  insertDebt: jest.fn(),
  reopenDebt: jest.fn(),
  settleDebt: jest.fn(),
  updateDebt: jest.fn(),
}));

type Element = Parameters<typeof fireEvent.press>[0];
const plain = (text: string) => text.replace(/ /g, ' ');

async function press(element: Element) {
  await act(async () => {
    fireEvent.press(element);
    await Promise.resolve();
  });
}

async function type(element: Element, text: string) {
  await act(async () => {
    fireEvent.changeText(element, text);
    await Promise.resolve();
  });
}

const jantar: Debt = {
  id: 1,
  kind: 'owed',
  person: 'Ana',
  description: 'Jantar',
  amountCents: 8000,
  date: '2026-11-20',
  settledAt: null,
};
const uber: Debt = {
  id: 2,
  kind: 'owe',
  person: 'Bia',
  description: null,
  amountCents: 2500,
  date: '2026-12-01',
  settledAt: null,
};
const show: Debt = {
  id: 3,
  kind: 'owed',
  person: 'Caio',
  description: 'Show',
  amountCents: 15000,
  date: '2026-09-01',
  settledAt: '2026-10-01',
};

beforeEach(() => {
  jest.mocked(getDebts).mockResolvedValue([]);
  jest.mocked(getDebtPeople).mockResolvedValue([]);
  jest.mocked(insertDebt).mockResolvedValue(10);
});

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe('aba Pendências', () => {
  it('mostra o estado vazio e mantém o atalho de novo gasto', async () => {
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nada pendente')).toBeTruthy());
    expect(screen.getByText('Pendências')).toBeTruthy();
    await press(screen.getByLabelText('Adicionar gasto'));
    expect(mockPush).toHaveBeenCalledWith('/lancamento');
  });

  it('mostra totais em aberto por tipo e agrupa por pessoa', async () => {
    jest.mocked(getDebts).mockResolvedValue([jantar, uber, show]);
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Jantar')).toBeTruthy());

    expect(plain(screen.getByLabelText(/^Total que me devem/).props.accessibilityLabel)).toBe(
      'Total que me devem R$ 80,00',
    );
    expect(plain(screen.getByLabelText(/^Total que eu devo/).props.accessibilityLabel)).toBe(
      'Total que eu devo R$ 25,00',
    );
    expect(plain(screen.getByLabelText(/^Saldo a receber/).props.accessibilityLabel)).toBe(
      'Saldo a receber R$ 55,00',
    );
    expect(screen.getByText('EM ABERTO')).toBeTruthy();
    expect(plain(screen.getByText(/^Te deve/).props.children)).toBe('Te deve R$ 80,00');
    expect(plain(screen.getByText(/^Você deve/).props.children)).toBe('Você deve R$ 25,00');
    // Quitados ficam recolhidos.
    expect(screen.getByText('QUITADOS (1)')).toBeTruthy();
    expect(screen.queryByText('Show')).toBeNull();
    await press(screen.getByLabelText('Ver quitados (1)'));
    expect(screen.getByText('Show')).toBeTruthy();
  });

  it('registra uma pendência com pessoa, tipo, valor e descrição', async () => {
    jest.mocked(getDebtPeople).mockResolvedValue(['Ana']);
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nova pendência')).toBeTruthy());

    await press(screen.getByText('Nova pendência'));
    await press(screen.getByLabelText('Eu devo'));
    expect(screen.getByLabelText('Eu devo').props.accessibilityState.selected).toBe(true);
    await press(screen.getByLabelText('Usar Ana'));
    await type(screen.getByLabelText('Valor da pendência'), '12,50');
    await type(screen.getByLabelText('Descrição da pendência'), 'Pizza');
    await press(screen.getByLabelText('Salvar pendência'));

    await waitFor(() =>
      expect(insertDebt).toHaveBeenCalledWith(expect.anything(), {
        kind: 'owe',
        person: 'Ana',
        description: 'Pizza',
        amountCents: 1250,
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );
  });

  it('valida pessoa e valor antes de salvar', async () => {
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nova pendência')).toBeTruthy());
    await press(screen.getByText('Nova pendência'));

    await press(screen.getByLabelText('Salvar pendência'));
    expect(screen.getByText('Informe a pessoa.')).toBeTruthy();
    await type(screen.getByLabelText('Pessoa'), 'Ana');
    await type(screen.getByLabelText('Valor da pendência'), '0');
    await press(screen.getByLabelText('Salvar pendência'));
    expect(screen.getByText('Informe um valor maior que zero.')).toBeTruthy();
    expect(insertDebt).not.toHaveBeenCalled();
  });

  it('marca como quitado e permite desfazer', async () => {
    jest.mocked(getDebts).mockResolvedValue([jantar]);
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Jantar')).toBeTruthy());

    await press(screen.getByLabelText('Marcar Jantar de Ana como quitado'));
    await waitFor(() =>
      expect(settleDebt).toHaveBeenCalledWith(expect.anything(), 1, expect.any(String)),
    );
    await waitFor(() => expect(screen.getByText('Jantar (Ana) quitado.')).toBeTruthy());
    await press(screen.getByLabelText('Desfazer'));
    await waitFor(() => expect(reopenDebt).toHaveBeenCalledWith(expect.anything(), 1));
  });

  it('edita e exclui uma pendência', async () => {
    jest.mocked(getDebts).mockResolvedValue([uber]);
    const screen = await render(<PendingScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Editar Eu devo de Bia')).toBeTruthy());

    await press(screen.getByLabelText('Editar Eu devo de Bia'));
    expect(screen.getByLabelText('Valor da pendência').props.value).toBe('R$ 25,00');
    await type(screen.getByLabelText('Valor da pendência'), '30,00');
    await press(screen.getByLabelText('Salvar alterações da pendência'));
    await waitFor(() =>
      expect(updateDebt).toHaveBeenCalledWith(expect.anything(), 2, {
        kind: 'owe',
        person: 'Bia',
        description: '',
        amountCents: 3000,
        date: '2026-12-01',
      }),
    );

    await press(screen.getByLabelText('Excluir Eu devo de Bia'));
    await waitFor(() => expect(deleteDebt).toHaveBeenCalledWith(expect.anything(), 2));
    await press(screen.getByLabelText('Desfazer'));
    await waitFor(() => expect(insertDebt).toHaveBeenCalledWith(expect.anything(), uber));
  });
});
