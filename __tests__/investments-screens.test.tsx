import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import InvestmentsScreen from '@/(tabs)/investimentos';
import InvestmentScreen from '@/investimento/[id]';
import {
  archiveInvestment,
  createInvestment,
  deleteMovement,
  deleteValuation,
  getInvestment,
  getInvestments,
  insertMovement,
  insertValuation,
  renameInvestment,
  restoreInvestment,
  updateMovement,
  type Investment,
  type InvestmentDetail,
} from '@/../src/db';
import { summarizeInvestment } from '@/../src/domain/investments';
import { WithToast } from '../test-utils/with-toast';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
  useLocalSearchParams: () => ({ id: '1' }),
}));
jest.mock('@expo/ui/community/datetime-picker', () => {
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const React = jest.requireActual<typeof import('react')>('react');
  const MockDateTimePicker = ({
    onValueChange,
  }: {
    onValueChange: (event: unknown, date: Date) => void;
  }) =>
    React.createElement(
      Pressable,
      {
        accessibilityLabel: 'Escolher 05/12/2026',
        onPress: () => onValueChange({}, new Date(2026, 11, 5, 12)),
      },
      React.createElement(Text, null, 'calendário'),
    );
  return { __esModule: true, default: MockDateTimePicker, DateTimePicker: MockDateTimePicker };
});
jest.mock('@/../src/db', () => ({
  archiveInvestment: jest.fn(),
  createInvestment: jest.fn(),
  deleteMovement: jest.fn(),
  deleteValuation: jest.fn(),
  getInvestment: jest.fn(),
  getInvestments: jest.fn(),
  insertMovement: jest.fn(),
  insertValuation: jest.fn(),
  renameInvestment: jest.fn(),
  restoreInvestment: jest.fn(),
  updateMovement: jest.fn(),
}));

type Element = Parameters<typeof fireEvent.press>[0];
const plain = (text: string) => text.replace(/ /g, ' ');
const label = (element: { props: { accessibilityLabel?: string } }) =>
  plain(element.props.accessibilityLabel ?? '');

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

const movements = [
  {
    id: 3,
    investmentId: 1,
    kind: 'withdrawal' as const,
    amountCents: 20000,
    date: '2026-11-20',
    note: null,
  },
  {
    id: 2,
    investmentId: 1,
    kind: 'deposit' as const,
    amountCents: 50000,
    date: '2026-11-10',
    note: '13º',
  },
  {
    id: 1,
    investmentId: 1,
    kind: 'deposit' as const,
    amountCents: 100000,
    date: '2026-10-01',
    note: null,
  },
];
const valuations = [{ id: 7, investmentId: 1, valueCents: 140000, date: '2026-12-01' }];

function detail(overrides: Partial<InvestmentDetail> = {}): InvestmentDetail {
  const base = { movements, valuations, ...overrides };
  return {
    id: 1,
    name: 'Caixinha',
    archivedAt: null,
    summary: summarizeInvestment(base.movements, base.valuations),
    ...base,
    ...overrides,
  };
}

const caixinha: Investment = {
  id: 1,
  name: 'Caixinha',
  archivedAt: null,
  summary: detail().summary,
};

beforeEach(() => {
  jest.mocked(getInvestments).mockResolvedValue([]);
  jest.mocked(getInvestment).mockResolvedValue(detail());
  jest.mocked(createInvestment).mockResolvedValue(5);
});

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

describe('aba Investimentos', () => {
  it('mostra o estado vazio e mantém o atalho de novo gasto', async () => {
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nenhum investimento')).toBeTruthy());
    expect(screen.queryByText('Em breve.')).toBeNull();
    await press(screen.getByLabelText('Adicionar gasto'));
    expect(mockPush).toHaveBeenCalledWith('/lancamento');
  });

  it('cria um investimento e abre o detalhe', async () => {
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Novo investimento')).toBeTruthy());
    await press(screen.getByText('Novo investimento'));
    await press(screen.getByLabelText('Criar investimento'));
    expect(screen.getByText('Informe o nome do investimento.')).toBeTruthy();

    await type(screen.getByLabelText('Nome do investimento'), 'Bitcoin');
    await press(screen.getByLabelText('Criar investimento'));
    await waitFor(() =>
      expect(createInvestment).toHaveBeenCalledWith(expect.anything(), 'Bitcoin'),
    );
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/investimento/[id]', params: { id: '5' } });
  });

  it('mostra o erro de nome repetido', async () => {
    jest
      .mocked(createInvestment)
      .mockRejectedValue(new TypeError('Já existe um investimento com esse nome.'));
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Novo investimento')).toBeTruthy());
    await press(screen.getByText('Novo investimento'));
    await type(screen.getByLabelText('Nome do investimento'), 'caixinha');
    await press(screen.getByLabelText('Criar investimento'));
    await waitFor(() =>
      expect(screen.getByText('Já existe um investimento com esse nome.')).toBeTruthy(),
    );
  });

  it('lista valor atual, investido e rendimento; arquivados ficam recolhidos', async () => {
    const stale = summarizeInvestment(
      [...movements, { kind: 'deposit', amountCents: 1, date: '2026-12-10' }],
      valuations,
    );
    jest
      .mocked(getInvestments)
      .mockResolvedValue([
        caixinha,
        { id: 2, name: 'Bitcoin', archivedAt: null, summary: stale },
        { id: 3, name: 'Ações', archivedAt: '2026-12-01', summary: summarizeInvestment([], []) },
      ]);
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Caixinha')).toBeTruthy());

    expect(label(screen.getByLabelText(/^Valor atual de Caixinha/))).toBe(
      'Valor atual de Caixinha: R$ 1.400,00',
    );
    expect(plain(screen.getAllByText(/^Rendimento /)[0].props.children)).toBe(
      'Rendimento +R$ 100,00',
    );
    expect(screen.getAllByText('Desatualizado')).toHaveLength(1);
    expect(screen.queryByText('Ações')).toBeNull();
    await press(screen.getByLabelText('Ver arquivados (1)'));
    await press(screen.getByLabelText('Restaurar Ações'));
    await waitFor(() => expect(restoreInvestment).toHaveBeenCalledWith(expect.anything(), 3));

    await press(screen.getByLabelText('Abrir Caixinha'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/investimento/[id]', params: { id: '1' } });
  });
});

describe('painel de investimentos', () => {
  it('não mostra o painel sem investimentos ativos', async () => {
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Nenhum investimento')).toBeTruthy());
    expect(screen.queryByText('Valor total')).toBeNull();
  });

  it('aceite: totais somam os investimentos e o pequeno continua visível', async () => {
    const tiny = summarizeInvestment(
      [{ kind: 'deposit', amountCents: 1000, date: '2026-12-01' }],
      [{ id: 9, valueCents: 100, date: '2026-12-02' }],
    );
    const novo = summarizeInvestment(
      [{ kind: 'deposit', amountCents: 60000, date: '2026-12-01' }],
      [],
    );
    jest
      .mocked(getInvestments)
      .mockResolvedValue([
        { id: 2, name: 'Moedinha', archivedAt: null, summary: tiny },
        caixinha,
        { id: 4, name: 'Tesouro', archivedAt: null, summary: novo },
        {
          id: 3,
          name: 'Ações',
          archivedAt: '2026-12-01',
          summary: summarizeInvestment(
            [{ kind: 'deposit', amountCents: 999900, date: '2026-01-01' }],
            [],
          ),
        },
      ]);
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Valor total')).toBeTruthy());

    // 1.400 (Caixinha) + 600 (Tesouro, sem valor atual) + 1 (Moedinha); arquivado fica de fora.
    expect(label(screen.getByLabelText(/^Valor total dos/))).toBe(
      'Valor total dos investimentos R$ 2.001,00',
    );
    expect(label(screen.getByLabelText(/^Total investido/))).toBe('Total investido R$ 1.910,00');
    // +100 da Caixinha e −9 da Moedinha, sobre 1.310 investidos com valor atual.
    expect(label(screen.getByLabelText(/^Rendimento total/))).toBe(
      'Rendimento total +R$ 91,00 (+6,9%)',
    );
    expect(
      screen.getByText('1 investimento sem valor atual: entra no total pelo valor investido.'),
    ).toBeTruthy();

    expect(label(screen.getByLabelText(/^Caixinha: /))).toBe('Caixinha: 70,0% do patrimônio');
    expect(label(screen.getByLabelText(/^Tesouro: /))).toBe('Tesouro: 30,0% do patrimônio');
    expect(label(screen.getByLabelText(/^Moedinha: /))).toBe('Moedinha: <0,1% do patrimônio');
    const order = screen.getAllByLabelText(/^Abrir /).map(label);
    expect(order.slice(0, 3)).toEqual(['Abrir Caixinha', 'Abrir Tesouro', 'Abrir Moedinha']);
  });

  it('rendimento negativo aparece com sinal e texto', async () => {
    const loss = summarizeInvestment(
      [{ kind: 'deposit', amountCents: 100000, date: '2026-12-01' }],
      [{ id: 1, valueCents: 90000, date: '2026-12-05' }],
    );
    jest
      .mocked(getInvestments)
      .mockResolvedValue([{ id: 1, name: 'Bitcoin', archivedAt: null, summary: loss }]);
    const screen = await render(<InvestmentsScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Valor total')).toBeTruthy());
    expect(screen.getByText('Rendimento (perda)')).toBeTruthy();
    expect(label(screen.getByLabelText(/^Rendimento total/))).toBe(
      'Rendimento total −R$ 100,00 (−10,0%)',
    );
    expect(plain(screen.getByText(/^Rendimento −/).props.children)).toBe('Rendimento −R$ 100,00');
  });
});

describe('tela do investimento', () => {
  it('aceite: mostra aportes, retirado, total investido e rendimento', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Caixinha')).toBeTruthy());
    expect(label(screen.getByLabelText(/^Valor atual R/))).toBe('Valor atual R$ 1.400,00');
    expect(label(screen.getByLabelText(/^Aportes/))).toBe('Aportes R$ 1.500,00');
    expect(label(screen.getByLabelText(/^Retirado/))).toBe('Retirado R$ 200,00');
    expect(label(screen.getByLabelText(/^Total investido/))).toBe('Total investido R$ 1.300,00');
    expect(label(screen.getByLabelText(/^Rendimento/))).toBe('Rendimento +R$ 100,00');
    expect(screen.getByText('Atualizado em 01/12/2026')).toBeTruthy();
    expect(screen.queryByText(/depois da última atualização/)).toBeNull();
    expect(screen.getByText('13º')).toBeTruthy();
  });

  it('avisa quando há movimento posterior à última atualização', async () => {
    jest.mocked(getInvestment).mockResolvedValue(
      detail({
        movements: [
          {
            id: 9,
            investmentId: 1,
            kind: 'deposit',
            amountCents: 100,
            date: '2026-12-10',
            note: null,
          },
          ...movements,
        ],
      }),
    );
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() =>
      expect(
        screen.getByText(/Há 1 movimento depois da última atualização \(01\/12\/2026\)/),
      ).toBeTruthy(),
    );
  });

  it('sem valor atual pede para atualizar', async () => {
    jest.mocked(getInvestment).mockResolvedValue(detail({ valuations: [] }));
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText(/Ainda sem valor atual/)).toBeTruthy());
    expect(label(screen.getByLabelText(/^Rendimento/))).toBe('Rendimento sem valor atual');
  });

  it('registra um aporte com data e observação', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Registrar aporte')).toBeTruthy());
    await press(screen.getByLabelText('Registrar aporte'));
    expect(screen.getByText('Novo aporte')).toBeTruthy();
    await press(screen.getByLabelText('Salvar movimento'));
    expect(screen.getByText('Informe um valor maior que zero.')).toBeTruthy();

    await type(screen.getByLabelText('Valor do movimento'), '250,50');
    await press(screen.getByLabelText(/^Abrir calendário/));
    await press(screen.getByLabelText('Escolher 05/12/2026'));
    await type(screen.getByLabelText('Observação do movimento'), 'Bônus');
    await press(screen.getByLabelText('Salvar movimento'));
    await waitFor(() =>
      expect(insertMovement).toHaveBeenCalledWith(expect.anything(), 1, {
        kind: 'deposit',
        amountCents: 25050,
        date: '2026-12-05',
        note: 'Bônus',
      }),
    );
  });

  it('registra uma retirada', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Registrar retirada')).toBeTruthy());
    await press(screen.getByLabelText('Registrar retirada'));
    expect(screen.getByLabelText('Retirada').props.accessibilityState.selected).toBe(true);
    await type(screen.getByLabelText('Valor do movimento'), '10,00');
    await press(screen.getByLabelText('Salvar movimento'));
    await waitFor(() =>
      expect(insertMovement).toHaveBeenCalledWith(
        expect.anything(),
        1,
        expect.objectContaining({
          kind: 'withdrawal',
          amountCents: 1000,
        }),
      ),
    );
  });

  it('atualiza o valor atual, já preenchido com o último valor', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Atualizar valor')).toBeTruthy());
    await press(screen.getByText('Atualizar valor'));
    expect(screen.getByLabelText('Novo valor atual').props.value).toBe('R$ 1.400,00');
    await type(screen.getByLabelText('Novo valor atual'), '1432,10');
    await press(screen.getByLabelText('Salvar valor atual'));
    await waitFor(() =>
      expect(insertValuation).toHaveBeenCalledWith(
        expect.anything(),
        1,
        143210,
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      ),
    );
  });

  it('edita um movimento tocando nele', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('13º')).toBeTruthy());
    await press(screen.getByLabelText(/^Editar aporte de R\$\s500,00/));
    expect(screen.getByText('Editar movimento')).toBeTruthy();
    expect(screen.getByLabelText('Valor do movimento').props.value).toBe('R$ 500,00');
    await type(screen.getByLabelText('Valor do movimento'), '600,00');
    await press(screen.getByLabelText('Salvar movimento'));
    await waitFor(() =>
      expect(updateMovement).toHaveBeenCalledWith(expect.anything(), 2, {
        kind: 'deposit',
        amountCents: 60000,
        date: '2026-11-10',
        note: '13º',
      }),
    );
  });

  it('exclui movimento e atualização com Desfazer', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('13º')).toBeTruthy());
    await press(screen.getByLabelText(/^Excluir retirada de R\$\s200,00/));
    await waitFor(() => expect(deleteMovement).toHaveBeenCalledWith(expect.anything(), 3));
    await press(screen.getByLabelText('Desfazer'));
    await waitFor(() =>
      expect(insertMovement).toHaveBeenCalledWith(
        expect.anything(),
        1,
        expect.objectContaining({
          kind: 'withdrawal',
          amountCents: 20000,
          date: '2026-11-20',
        }),
      ),
    );

    await press(screen.getByLabelText('Excluir atualização de 01/12/2026'));
    await waitFor(() => expect(deleteValuation).toHaveBeenCalledWith(expect.anything(), 7));
    await press(screen.getByLabelText('Desfazer'));
    await waitFor(() =>
      expect(insertValuation).toHaveBeenCalledWith(expect.anything(), 1, 140000, '2026-12-01'),
    );
  });

  it('renomeia e arquiva', async () => {
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByLabelText('Renomear Caixinha')).toBeTruthy());
    await press(screen.getByLabelText('Renomear Caixinha'));
    await type(screen.getByLabelText('Novo nome do investimento'), 'Caixinha Nubank');
    await press(screen.getByText('Salvar nome'));
    await waitFor(() =>
      expect(renameInvestment).toHaveBeenCalledWith(expect.anything(), 1, 'Caixinha Nubank'),
    );

    await press(screen.getByLabelText('Arquivar Caixinha'));
    await waitFor(() =>
      expect(archiveInvestment).toHaveBeenCalledWith(
        expect.anything(),
        1,
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      ),
    );
  });

  it('investimento arquivado mostra o aviso e permite restaurar', async () => {
    jest.mocked(getInvestment).mockResolvedValue(detail({ archivedAt: '2026-12-01' }));
    const screen = await render(<InvestmentScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText(/Arquivado em 01\/12\/2026/)).toBeTruthy());
    expect(screen.queryByText('Atualizar valor')).toBeNull();
    await press(screen.getByText('Restaurar'));
    await waitFor(() => expect(restoreInvestment).toHaveBeenCalledWith(expect.anything(), 1));
  });
});
