import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';

import DataScreen from '@/dados';
import ImportScreen from '@/importar';
import { Share } from 'react-native';

import { clearErrorLog, reportError } from '@/../src/feedback/error-log';
import {
  checkDatabaseSchema,
  exportBackup,
  getExpenseImportContext,
  getMovementImportContext,
  importExpenses,
  importMovements,
  restoreBackup,
} from '@/../src/db';
import { pickTextFile, saveTextFile } from '@/../src/files/data-files';
import { BACKUP_TABLES, type Backup } from '@/../src/domain/backup';
import { WithToast } from '../test-utils/with-toast';

let mockParams: Record<string, string> = { tipo: 'gastos' };
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(effect, []);
  },
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/../src/db', () => {
  const actual = jest.requireActual<typeof import('@/../src/db/import')>('@/../src/db/import');
  return {
    MIGRATION_NAMES: ['001_initial', '014_investments'],
    checkDatabaseSchema: jest.fn().mockResolvedValue([]),
    rowsToImport: actual.rowsToImport,
    getExpenseImportContext: jest.fn(),
    getMovementImportContext: jest.fn(),
    importExpenses: jest.fn(),
    importMovements: jest.fn(),
    exportBackup: jest.fn(),
    restoreBackup: jest.fn(),
  };
});
jest.mock('@/../src/files/data-files', () => ({
  pickTextFile: jest.fn(),
  saveTextFile: jest.fn(),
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

const categories = ['Transporte', 'Lazer', 'Mensalidades', 'Necessidades'];

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { tipo: 'gastos' };
  jest.mocked(getExpenseImportContext).mockResolvedValue({
    categories,
    existing: [
      {
        date: '2026-11-07',
        valueCents: 2400,
        categoryName: 'Lazer',
        description: 'Estacionamento',
      },
    ],
  });
  jest
    .mocked(getMovementImportContext)
    .mockResolvedValue({ investments: ['Tesouro'], existing: [] });
  jest
    .mocked(importExpenses)
    .mockResolvedValue({ imported: 2, createdCategories: 0, planMonth: null });
  jest.mocked(importMovements).mockResolvedValue({ imported: 2, createdInvestments: 1 });
});
afterEach(cleanup);

describe('Importar gastos', () => {
  it('pré-visualiza, pede o mês das linhas sem data e importa só as novas', async () => {
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getExpenseImportContext).toHaveBeenCalled());

    await type(
      screen.getByLabelText('Texto da planilha'),
      [
        '07/11/2026;R$ 52,94;Maquiagem;Lazer',
        '07/11/2026;R$ 24,00;Estacionamento;Lazer',
        ';R$ 31,90;spotify;Mensalidades',
        '08/11/2026;abc;Pastel;Lazer',
      ].join('\n'),
    );

    // Hero: 2 novos (o estacionamento já existe, a linha "abc" tem erro).
    expect(screen.getByLabelText('2 gastos, R$ 84,84')).toBeTruthy();
    expect(screen.getByText('1 duplicado (fora)')).toBeTruthy();
    expect(screen.getByText('1 linha com erro')).toBeTruthy();
    expect(screen.getByText('Linha 4: Valor inválido: "abc"')).toBeTruthy();
    expect(screen.getByText('1 linha não tem data e vai para o dia 1 deste mês.')).toBeTruthy();
    // Sugere o mês das linhas com data.
    expect(screen.getByLabelText('Mês escolhido: Novembro 2026')).toBeTruthy();

    await press(screen.getByLabelText('Mês anterior'));
    expect(screen.getByLabelText('Mês escolhido: Outubro 2026')).toBeTruthy();
    expect(screen.getByText('01/10/2026 · Mensalidades · sem data na planilha')).toBeTruthy();

    await press(screen.getByLabelText('Importar 2 gastos'));
    expect(importExpenses).toHaveBeenCalledTimes(1);
    const [, rows, options] = jest.mocked(importExpenses).mock.calls[0];
    expect(rows.map((row) => [row.date, row.valueCents, row.description])).toEqual([
      ['2026-11-07', 5294, 'Maquiagem'],
      ['2026-10-01', 3190, 'spotify'],
    ]);
    expect(options).toEqual({ plan: null, planMonth: null });
    await waitFor(() => expect(screen.getByText('2 gastos importados.')).toBeTruthy());
  });

  it('duplicados entram só se pedir', async () => {
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getExpenseImportContext).toHaveBeenCalled());
    await type(screen.getByLabelText('Texto da planilha'), '07/11/2026;24;Estacionamento;Lazer');
    expect(screen.getByLabelText('Nada novo para importar').props.accessibilityState.disabled).toBe(
      true,
    );
    await press(screen.getByLabelText('Importar duplicados também'));
    await press(screen.getByLabelText('Importar 1 gasto'));
    expect(jest.mocked(importExpenses).mock.calls[0][1]).toHaveLength(1);
  });

  it('aba do mês colada inteira importa também renda e planejado', async () => {
    const tab = [
      '\tRenda\tR$3.200\t\t\t\t\tData\tValor\tDescrição\tCategoria',
      '\tPlanejado\tR$400\t\t\t\t\t07/11/2026\tR$ 10,00\tPastel\tLazer',
      '\t\t\tPlanejado\tGastos\tDiferença',
      '\tTotais\t\tR$400\tR$10\tR$390',
      '\tLazer\t\tR$350\tR$10\tR$340',
      '\tTransporte\t\tR$50\tR$0\tR$50',
    ].join('\n');
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getExpenseImportContext).toHaveBeenCalled());
    await type(screen.getByLabelText('Texto da planilha'), tab);

    expect(screen.getByLabelText('Mês escolhido: Novembro 2026')).toBeTruthy();
    expect(
      screen.getByText('Renda R$ 3.200,00 e planejado de 2 categorias (R$ 400,00)', {
        normalizer: plain,
      }),
    ).toBeTruthy();
    await press(screen.getByLabelText('Importar 1 gasto'));
    expect(jest.mocked(importExpenses).mock.calls[0][2]).toEqual({
      plan: {
        incomeCents: 320000,
        budgets: [
          { categoryName: 'Lazer', plannedCents: 35000 },
          { categoryName: 'Transporte', plannedCents: 5000 },
        ],
      },
      planMonth: '2026-11',
    });
  });

  it('lê um arquivo CSV escolhido', async () => {
    jest
      .mocked(pickTextFile)
      .mockResolvedValue({
        name: 'NOV-26.csv',
        text: 'data,valor,descricao,categoria\n10/11/2026,"5,00",Café,Lazer',
      });
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getExpenseImportContext).toHaveBeenCalled());
    await press(screen.getByText('Escolher arquivo CSV'));
    expect(pickTextFile).toHaveBeenCalledWith('csv');
    await waitFor(() => expect(screen.getByText('Arquivo: NOV-26.csv')).toBeTruthy());
    expect(screen.getByLabelText('1 gasto, R$ 5,00')).toBeTruthy();
  });
});

describe('Importar aportes e retiradas', () => {
  it('colunas da aba Poupança com investimento e tipo escolhidos', async () => {
    mockParams = { tipo: 'movimentos' };
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getMovementImportContext).toHaveBeenCalled());
    await type(
      screen.getByLabelText('Texto da planilha'),
      'Valor\tMês\nR$ 2.548,44\tjun./25\nR$ 550,00\tjul./25',
    );
    expect(screen.getByText('Escolha de qual investimento são essas linhas.')).toBeTruthy();

    await type(screen.getByLabelText('Nome do investimento'), 'Poupança Nubank');
    await press(screen.getByLabelText('Retiradas'));
    expect(screen.getByText('Investimentos novos: Poupança Nubank')).toBeTruthy();
    await press(screen.getByLabelText('Importar 2 movimentos'));
    const rows = jest.mocked(importMovements).mock.calls[0][1];
    expect(rows.map((row) => [row.investmentName, row.kind, row.valueCents, row.date])).toEqual([
      ['Poupança Nubank', 'withdrawal', 254844, '2025-06-01'],
      ['Poupança Nubank', 'withdrawal', 55000, '2025-07-01'],
    ]);
    await waitFor(() =>
      expect(screen.getByText('2 movimentos importados, 1 investimento criado.')).toBeTruthy(),
    );
  });

  it('CSV completo usa o investimento existente', async () => {
    mockParams = { tipo: 'movimentos' };
    const screen = await render(<ImportScreen />, { wrapper: WithToast });
    await waitFor(() => expect(getMovementImportContext).toHaveBeenCalled());
    await press(screen.getByLabelText('CSV completo'));
    await type(screen.getByLabelText('Texto da planilha'), 'tesouro;aporte;1.000;01/10/2026');
    await press(screen.getByLabelText('Importar 1 movimento'));
    expect(jest.mocked(importMovements).mock.calls[0][1][0]).toMatchObject({
      investmentName: 'Tesouro',
      kind: 'deposit',
      valueCents: 100000,
    });
  });
});

describe('Planilha e backup', () => {
  const backup = {
    format: 'app-gastos-backup' as const,
    version: 1,
    exportedAt: '2026-12-14 09:05',
    migrations: ['001_initial'],
    tables: Object.fromEntries(
      BACKUP_TABLES.map((table) => [table, []]),
    ) as unknown as Backup['tables'],
  };

  it('exporta o backup como arquivo JSON', async () => {
    jest.mocked(exportBackup).mockResolvedValue(backup);
    const screen = await render(<DataScreen />, { wrapper: WithToast });
    await press(screen.getByText('Exportar backup'));
    await waitFor(() =>
      expect(saveTextFile).toHaveBeenCalledWith(
        'backup-gastos-2026-12-14.json',
        JSON.stringify(backup),
        'application/json',
      ),
    );
    expect(screen.getByText('Backup salvo')).toBeTruthy();
    expect(
      screen.getByText('backup-gastos-2026-12-14.json. Guarde no Drive ou mande para você mesmo.'),
    ).toBeTruthy();
  });

  it('mostra o conteúdo do backup e só restaura ao confirmar', async () => {
    const full = {
      ...backup,
      tables: { ...backup.tables, transactions: [{ id: 1 }, { id: 2 }], debts: [{ id: 1 }] },
    };
    jest
      .mocked(pickTextFile)
      .mockResolvedValue({ name: 'backup-gastos-2026-12-14.json', text: JSON.stringify(full) });
    const screen = await render(<DataScreen />, { wrapper: WithToast });
    await press(screen.getByText('Restaurar backup'));
    await waitFor(() => expect(screen.getByText('Backup de 14/12/2026 às 09:05')).toBeTruthy());
    expect(screen.getByText('2 gastos')).toBeTruthy();
    expect(screen.getByText('1 pendência')).toBeTruthy();
    expect(restoreBackup).not.toHaveBeenCalled();

    await press(screen.getByText('Substituir meus dados'));
    expect(jest.mocked(restoreBackup).mock.calls[0][1].tables.transactions).toHaveLength(2);
    await waitFor(() => expect(screen.getByText('Backup restaurado')).toBeTruthy());
    expect(screen.getByText('Seus dados agora são os do arquivo.')).toBeTruthy();
  });

  it('mostra o diagnóstico: banco em ordem e nenhum erro', async () => {
    clearErrorLog();
    const screen = await render(<DataScreen />, { wrapper: WithToast });
    await waitFor(() => expect(screen.getByText('Banco de dados em ordem')).toBeTruthy());
    expect(screen.getByText('Nenhum erro desde que o app abriu.')).toBeTruthy();
  });

  it('mostra problemas do banco e os erros reais, e compartilha os detalhes', async () => {
    jest.mocked(checkDatabaseSchema).mockResolvedValueOnce(['A tabela debts não existe.']);
    clearErrorLog();
    reportError('Mês: carregar', new Error('no such table: debts'));
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const screen = await render(<DataScreen />, { wrapper: WithToast });

    await waitFor(() => expect(screen.getByText('O banco de dados tem um problema')).toBeTruthy());
    expect(screen.getByText('A tabela debts não existe.')).toBeTruthy();
    expect(screen.getByText('Mês: carregar')).toBeTruthy();
    expect(screen.getByText(/no such table: debts/)).toBeTruthy();

    await press(screen.getByText('Compartilhar detalhes'));
    const message = share.mock.calls[0][0].message ?? '';
    expect(message).toContain('A tabela debts não existe.');
    expect(message).toContain('Mês: carregar\nno such table: debts');

    await press(screen.getByText('Limpar lista'));
    expect(screen.getByText('Nenhum erro desde que o app abriu.')).toBeTruthy();
    share.mockRestore();
  });

  it('recusa um arquivo que não é backup', async () => {
    jest.mocked(pickTextFile).mockResolvedValue({ name: 'planilha.json', text: '{"x":1}' });
    const screen = await render(<DataScreen />, { wrapper: WithToast });
    await press(screen.getByText('Restaurar backup'));
    await waitFor(() =>
      expect(screen.getByText('O arquivo não é um backup deste app.')).toBeTruthy(),
    );
    expect(screen.queryByText('Substituir meus dados')).toBeNull();
  });
});
