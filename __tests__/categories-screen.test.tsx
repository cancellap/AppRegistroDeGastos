import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import {
  archiveCategory,
  createCategory,
  getCategories,
} from '@/../src/db';

jest.mock('@/../src/db', () => ({
  archiveCategory: jest.fn(),
  createCategory: jest.fn(),
  getCategories: jest.fn(),
  renameCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('tela de categorias', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('lista categorias ativas e arquivadas e permite criar', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Casa', archivedAt: null },
      { id: 2, name: 'Antiga', archivedAt: '2026-01-01' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    expect(screen.getByText('Ativas')).toBeTruthy();
    expect(screen.getByText('Arquivadas')).toBeTruthy();
    expect(screen.getByText('Antiga')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Nome da nova categoria'), 'Lazer');
    await act(async () => { await Promise.resolve(); });
    fireEvent.press(screen.getByLabelText('Criar categoria'));
    await act(async () => { await Promise.resolve(); });
    expect(createCategory).toHaveBeenCalledWith(expect.anything(), 'Lazer');
  });

  it('arquiva uma categoria pela tela', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 3, name: 'Transporte', archivedAt: null },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Transporte')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Arquivar Transporte'));
    });
    expect(archiveCategory).toHaveBeenCalledWith(expect.anything(), 3);
  });

});
