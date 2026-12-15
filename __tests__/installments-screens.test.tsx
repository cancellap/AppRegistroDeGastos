import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import QuickExpenseScreen from '@/lancamento';
import InstallmentsScreen from '@/parcelamentos';
import {
  cancelInstallmentPlan,
  getActiveCategories,
  getInstallmentPlans,
  getLastCategoryId,
  insertInstallmentPurchase,
  insertRecurringTransaction,
  insertTransaction,
  type Category,
  type InstallmentPlan,
} from '@/../src/db';
import { useLaunchDateStore } from '@/../src/stores/launch-date';
import { WithToast } from '../test-utils/with-toast';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));
let mockSearchParams: { month?: string } = {};
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
  useLocalSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/../src/db', () => ({
  applyRecurringExpenses: jest.fn(),
  cancelInstallmentPlan: jest.fn(),
  getActiveCategories: jest.fn(),
  getDescriptionSuggestions: jest.fn().mockResolvedValue([]),
  getInstallmentPlans: jest.fn(),
  getLastCategoryId: jest.fn(),
  insertInstallmentPurchase: jest.fn(),
  insertRecurringTransaction: jest.fn(),
  insertTransaction: jest.fn(),
}));

const categories: Category[] = [
  { id: 1, name: 'Compras', icon: 'tag', color: '#6B7280' },
  { id: 2, name: 'Parcelas', icon: 'cart', color: '#DC2626' },
];

const tv: InstallmentPlan = {
  id: 7,
  description: 'TV',
  totalCents: 300000,
  installments: 10,
  firstNumber: 1,
  categoryId: 1,
  categoryName: 'Compras',
  icon: 'tag',
  color: '#2563EB',
  day: 10,
  startMonth: '2026-10',
  status: 'active',
  installmentCents: 30000,
  paidCount: 3,
  futureCount: 7,
  futureCents: 210000,
  nextDate: '2027-01-10',
  endDate: '2027-07-10',
};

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

beforeEach(() => {
  // A tela usa o "hoje" do relógio; fixá-lo evita que o teste quebre com a passagem dos dias.
  jest.useFakeTimers({ now: new Date(2026, 11, 14, 12), advanceTimers: true });
  jest.mocked(getActiveCategories).mockResolvedValue(categories);
  jest.mocked(getLastCategoryId).mockResolvedValue(1);
  useLaunchDateStore.setState({ date: '2026-12-14', observedToday: '2026-12-14' });
});

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe('Parcelar no lançamento', () => {
  it('mostra a prévia e salva o total parcelado', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Compras')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '100,00');
    await type(screen.getByLabelText('Descrição do gasto'), 'Fone');
    await press(screen.getByLabelText('Parcelar'));
    expect(screen.getByText('Valor total da compra')).toBeTruthy();
    // Como na planilha, a categoria "Parcelas" vem selecionada.
    expect(screen.getByLabelText('Categoria Parcelas').props.accessibilityState.selected).toBe(
      true,
    );
    await press(screen.getByLabelText('Parcelar em 3x'));

    expect(
      screen.getByText(/^3x, a primeira de R\$\s33,33 \(a última de R\$\s33,34\)$/),
    ).toBeTruthy();
    expect(screen.getByText('3 lançamentos · de 12/2026 a 02/2027')).toBeTruthy();

    await press(screen.getByLabelText('Salvar gasto'));
    await waitFor(() =>
      expect(insertInstallmentPurchase).toHaveBeenCalledWith(expect.anything(), {
        totalCents: 10000,
        installments: 3,
        firstNumber: 1,
        categoryId: 2,
        date: '2026-12-14',
        description: 'Fone',
      }),
    );
    expect(insertTransaction).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('Parcelamento salvo')).toBeTruthy());
    expect(screen.getByText('3 parcelas, até 02/2027.')).toBeTruthy();
    expect(screen.getByLabelText('Parcelar').props.accessibilityState.checked).toBe(false);
  });

  it('cadastra parcelamento em andamento começando da parcela N', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Compras')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '1000,00');
    await press(screen.getByLabelText('Parcelar'));
    await press(screen.getByLabelText('Parcelar em 10x'));
    for (let step = 0; step < 7; step += 1) {
      await press(screen.getByLabelText('Próxima parcela inicial'));
    }
    expect(screen.getByLabelText('Começa na parcela 8 de 10')).toBeTruthy();
    expect(screen.getByText('3 lançamentos · de 12/2026 a 02/2027')).toBeTruthy();

    await press(screen.getByLabelText('Salvar gasto'));
    await waitFor(() =>
      expect(insertInstallmentPurchase).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ totalCents: 100000, installments: 10, firstNumber: 8 }),
      ),
    );
  });

  it('não deixa Parcelar e Repetir todo mês ligados ao mesmo tempo', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Compras')).toBeTruthy());

    await press(screen.getByLabelText('Repetir todo mês'));
    await press(screen.getByLabelText('Parcelar'));
    expect(screen.getByLabelText('Parcelar').props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText('Repetir todo mês').props.accessibilityState.checked).toBe(false);

    await press(screen.getByLabelText('Repetir todo mês'));
    expect(screen.getByLabelText('Repetir todo mês').props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText('Parcelar').props.accessibilityState.checked).toBe(false);

    await type(screen.getByLabelText('Valor do gasto'), '39,90');
    await press(screen.getByLabelText('Salvar gasto'));
    await waitFor(() => expect(insertRecurringTransaction).toHaveBeenCalled());
    expect(insertInstallmentPurchase).not.toHaveBeenCalled();
  });

  it('recusa total menor que um centavo por parcela', async () => {
    const screen = await render(<QuickExpenseScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Categoria Compras')).toBeTruthy());

    await type(screen.getByLabelText('Valor do gasto'), '0,02');
    await press(screen.getByLabelText('Parcelar'));
    await press(screen.getByLabelText('Parcelar em 3x'));
    await press(screen.getByLabelText('Salvar gasto'));

    expect(screen.getByText('O total é pequeno demais para tantas parcelas.')).toBeTruthy();
    expect(insertInstallmentPurchase).not.toHaveBeenCalled();
  });
});

describe('tela Parcelamentos', () => {
  it('mostra o estado vazio', async () => {
    jest.mocked(getInstallmentPlans).mockResolvedValue([]);
    const screen = await render(<InstallmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nenhum parcelamento ainda')).toBeTruthy());
  });

  it('mostra o andamento e cancela com segundo toque', async () => {
    jest
      .mocked(getInstallmentPlans)
      .mockResolvedValue([
        tv,
        {
          ...tv,
          id: 8,
          description: 'Sofá',
          status: 'cancelled',
          paidCount: 2,
          futureCount: 0,
          futureCents: 0,
          nextDate: null,
        },
      ]);
    jest.mocked(cancelInstallmentPlan).mockResolvedValue(7);
    const screen = await render(<InstallmentsScreen />, { wrapper: WithToast });

    await waitFor(() => expect(screen.getByText('TV')).toBeTruthy());
    expect(screen.getByText('EM ANDAMENTO')).toBeTruthy();
    expect(screen.getByText('QUITADOS E CANCELADOS')).toBeTruthy();
    expect(screen.getByLabelText('3 de 10 parcelas pagas')).toBeTruthy();
    expect(screen.getByText('Cancelado')).toBeTruthy();
    expect(plain(screen.getByLabelText(/^Total ainda a pagar/).props.accessibilityLabel)).toBe(
      'Total ainda a pagar R$ 2.100,00',
    );

    await press(screen.getByLabelText('Cancelar TV'));
    expect(cancelInstallmentPlan).not.toHaveBeenCalled();
    await press(screen.getByLabelText('Confirmar cancelar TV'));
    await waitFor(() =>
      expect(cancelInstallmentPlan).toHaveBeenCalledWith(expect.anything(), 7, expect.any(String)),
    );
    await waitFor(() => expect(screen.getByText('TV cancelado')).toBeTruthy());
    expect(screen.getByText('7 parcelas futuras removidas; as já pagas continuam.')).toBeTruthy();
  });
});
