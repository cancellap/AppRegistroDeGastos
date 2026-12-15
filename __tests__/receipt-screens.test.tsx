import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import QuickExpenseScreen from '@/app/lancamento';
import {
  getActiveCategories,
  getLastCategoryId,
  insertInstallmentPurchase,
  insertTransaction,
  type Category,
} from '@/db';
import type { ReceiptReading } from '@/domain/receipt';
import { deletePhoto, isReceiptReaderAvailable } from '@/receipt/reader';
import { useReceiptStore } from '@/receipt/store';
import { useLaunchDateStore } from '@/stores/launch-date';
import { WithToast } from '../test-utils/with-toast';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => effect(), [effect]);
  },
  useLocalSearchParams: () => ({}),
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));
jest.mock('@/receipt/reader', () => ({
  isReceiptReaderAvailable: jest.fn(() => true),
  deletePhoto: jest.fn(),
}));
jest.mock('@/db', () => ({
  applyRecurringExpenses: jest.fn(),
  getActiveCategories: jest.fn(),
  getCategoryUsage: jest.fn().mockResolvedValue(null),
  getDescriptionSuggestions: jest.fn().mockResolvedValue([]),
  getLastCategoryId: jest.fn(),
  insertInstallmentPurchase: jest.fn(),
  insertRecurringTransaction: jest.fn(),
  insertTransaction: jest.fn(),
}));

const categories: Category[] = [
  { id: 1, name: 'Necessidades', icon: 'cart', color: '#EA580C' },
  { id: 2, name: 'Parcelas', icon: 'cart', color: '#DC2626' },
];

const plain = (text: string) => text.replace(/ /g, ' ');

function pending(reading: Partial<ReceiptReading>) {
  useReceiptStore.getState().setPending({
    photoUri: 'file:///cache/notinha.jpg',
    reading: {
      amountCents: null,
      amountConfidence: null,
      date: null,
      installments: null,
      zeroTotal: false,
      ...reading,
    },
  });
}

async function press(element: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(element);
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 15, 12), advanceTimers: true });
  jest.mocked(getActiveCategories).mockResolvedValue(categories);
  jest.mocked(getLastCategoryId).mockResolvedValue(1);
  useLaunchDateStore.setState({ date: '2026-12-15', observedToday: '2026-12-15' });
});

afterEach(async () => {
  await cleanup();
  useReceiptStore.setState({ pending: null, lastText: null });
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe('Novo gasto preenchido pela notinha', () => {
  it('mostra o botão Ler notinha quando o leitor existe', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());
    await press(screen.getByLabelText('Ler notinha'));
    expect(mockPush).toHaveBeenCalledWith('/ler-notinha');
  });

  it('esconde o botão sem o leitor (Expo Go e web)', async () => {
    jest.mocked(isReceiptReaderAvailable).mockReturnValue(false);
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());
    expect(screen.queryByLabelText('Ler notinha')).toBeNull();
    jest.mocked(isReceiptReaderAvailable).mockReturnValue(true);
  });

  it('preenche valor e data; a data lida não muda a data fixada', async () => {
    pending({ amountCents: 3290, amountConfidence: 'high', date: '2026-12-14' });
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());

    expect(screen.getByText('Lido da notinha. Confira antes de salvar.')).toBeTruthy();
    expect(plain(screen.getByLabelText('Valor do gasto').props.value)).toBe('R$ 32,90');
    expect(screen.getByLabelText('Usar Ontem').props.accessibilityState.selected).toBe(true);
    expect(screen.getByText(/Lida da notinha/)).toBeTruthy();

    await press(screen.getByLabelText('Salvar gasto'));
    await waitFor(() =>
      expect(insertTransaction).toHaveBeenCalledWith(expect.anything(), 3290, 1, '2026-12-14', ''),
    );
    expect(useLaunchDateStore.getState().date).toBe('2026-12-15');
    expect(deletePhoto).toHaveBeenCalledWith('file:///cache/notinha.jpg');
    await waitFor(() =>
      expect(screen.queryByText('Lido da notinha. Confira antes de salvar.')).toBeNull(),
    );
    expect(screen.getByLabelText('Usar Hoje').props.accessibilityState.selected).toBe(true);
  });

  it('compra parcelada na maquininha liga o Parcelar com as parcelas lidas', async () => {
    pending({ amountCents: 15990, amountConfidence: 'high', date: '2026-11-11', installments: 3 });
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());

    expect(screen.getByLabelText('Parcelar').props.accessibilityState.checked).toBe(true);
    expect(screen.getByText('Compra em 3x: o parcelamento já está ligado.')).toBeTruthy();
    await press(screen.getByLabelText('Salvar gasto'));
    await waitFor(() =>
      expect(insertInstallmentPurchase).toHaveBeenCalledWith(expect.anything(), {
        totalCents: 15990,
        installments: 3,
        firstNumber: 1,
        categoryId: 2,
        date: '2026-11-11',
        description: '',
      }),
    );
  });

  it('sem total: avisa para digitar o valor; escolher outra data descarta a lida', async () => {
    pending({ date: '2026-12-10' });
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());

    expect(screen.getByText('Não achei o total. Digite o valor.')).toBeTruthy();
    expect(screen.getByLabelText('Valor do gasto').props.value).toBe('');
    await press(screen.getByLabelText('Usar Hoje'));
    expect(screen.queryByText(/Lida da notinha/)).toBeNull();
  });

  it('fechar a faixa apaga a foto e mantém o valor', async () => {
    pending({ amountCents: 5000, amountConfidence: 'low' });
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Necessidades')).toBeTruthy());

    expect(screen.getByText('Confira o valor: não achei o “total”.')).toBeTruthy();
    await press(screen.getByLabelText('Fechar o aviso da notinha'));
    expect(deletePhoto).toHaveBeenCalledWith('file:///cache/notinha.jpg');
    expect(plain(screen.getByLabelText('Valor do gasto').props.value)).toBe('R$ 50,00');
  });
});
