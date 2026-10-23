import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import { getCategories, renameCategory, restoreCategory } from '@/../src/db';

jest.mock('@/../src/db', () => ({
  archiveCategory: jest.fn(),
  createCategory: jest.fn(),
  getCategories: jest.fn(),
  renameCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('ações acessíveis da tela de categorias', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('renomeia uma categoria pela tela mantendo seu identificador', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 8, name: 'Casa', archivedAt: null },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Renomear Casa'));
    });
    await waitFor(() => expect(screen.getByLabelText('Nome da categoria Casa')).toBeTruthy());
    fireEvent.changeText(screen.getByLabelText('Nome da categoria Casa'), 'Moradia');
    await waitFor(() => expect(screen.getByLabelText('Nome da categoria Casa').props.value).toBe('Moradia'));
    fireEvent.press(screen.getByLabelText('Salvar nome Casa'));
    await act(async () => { await Promise.resolve(); });

    expect(renameCategory).toHaveBeenCalledWith(expect.anything(), 8, 'Moradia');
  });

  it('restaura uma categoria arquivada pela tela', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 9, name: 'Antiga', archivedAt: '2026-01-01' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Antiga')).toBeTruthy());

    fireEvent.press(screen.getByLabelText('Restaurar Antiga'));
    await act(async () => { await Promise.resolve(); });

    expect(restoreCategory).toHaveBeenCalledWith(expect.anything(), 9);
  });
});
