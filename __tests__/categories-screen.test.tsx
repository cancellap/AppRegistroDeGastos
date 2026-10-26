import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import {
  archiveCategory,
  createCategory,
  getCategories,
} from '@/../src/db';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('../__mocks__/react-native-reanimated'),
  getUseOfValueInStyleWarning: () => 'Aviso de estilo inline do Reanimated.',
}));

jest.mock('@/../src/db', () => ({
  archiveCategory: jest.fn(),
  createCategory: jest.fn(),
  getCategories: jest.fn(),
  updateCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('tela de categorias', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  it('lista categorias ativas e arquivadas e permite criar', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
      { id: 2, name: 'Antiga', archivedAt: '2026-01-01', icon: 'tag', color: '#6B7280' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    expect(screen.getByText('Ativas')).toBeTruthy();
    expect(screen.getByText('Arquivadas')).toBeTruthy();
    expect(screen.getByText('Antiga')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Nome da nova categoria'), 'Lazer');
    await act(async () => { await Promise.resolve(); });
    await fireEvent.press(screen.getByLabelText('Criar categoria'));
    await act(async () => { await Promise.resolve(); });
    expect(createCategory).toHaveBeenCalledWith(expect.anything(), 'Lazer', {
      icon: 'tag', color: '#6B7280',
    });
  });

  it('arquiva uma categoria pela tela', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 3, name: 'Transporte', archivedAt: null, icon: 'car', color: '#2563EB' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Transporte')).toBeTruthy());

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Arquivar Transporte'));
    });
    expect(archiveCategory).toHaveBeenCalledWith(expect.anything(), 3);
  });

  it('envia a aparência escolhida ao criar uma categoria', async () => {
    jest.mocked(getCategories).mockResolvedValue([]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Nenhuma categoria ativa.')).toBeTruthy());

    await act(async () => {
      await fireEvent.changeText(screen.getByLabelText('Nome da nova categoria'), 'Casa');
    });
    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cor Verde'));
    await fireEvent.press(screen.getByLabelText('Criar categoria'));

    expect(createCategory).toHaveBeenCalledWith(expect.anything(), 'Casa', {
      icon: 'house', color: '#16A34A',
    });
  });

  it('mostra erro ao falhar o salvamento da aparência', async () => {
    jest.mocked(getCategories).mockResolvedValue([]);
    jest.mocked(createCategory).mockRejectedValueOnce(new Error('Não foi possível salvar a categoria.'));
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Nenhuma categoria ativa.')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Criar categoria'));

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar a categoria.');
  });

});
