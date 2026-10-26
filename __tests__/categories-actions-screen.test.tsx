import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import { getCategories, updateCategory, restoreCategory } from '@/../src/db';

// O plugin Babel acessa este utilitário até para cores comuns com propriedade .value.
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

describe('ações acessíveis da tela de categorias', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  it('renomeia uma categoria pela tela mantendo seu identificador', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 8, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Editar Casa'));
    });
    await waitFor(() => expect(screen.getByLabelText('Nome da categoria Casa')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Nome da categoria Casa'), 'Moradia');
    await waitFor(() => expect(screen.getByLabelText('Nome da categoria Casa').props.value).toBe('Moradia'));
    await fireEvent.press(screen.getByLabelText('Salvar categoria Casa'));
    await act(async () => { await Promise.resolve(); });

    expect(updateCategory).toHaveBeenCalledWith(expect.anything(), 8, 'Moradia', {
      icon: 'house', color: '#16A34A',
    });
  });

  it('restaura uma categoria arquivada pela tela', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 9, name: 'Antiga', archivedAt: '2026-01-01', icon: 'tag', color: '#6B7280' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Antiga')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Restaurar Antiga'));
    await act(async () => { await Promise.resolve(); });

    expect(restoreCategory).toHaveBeenCalledWith(expect.anything(), 9);
  });

  it('envia as escolhas de ícone e cor ao salvar uma categoria existente', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 8, name: 'Casa', archivedAt: null, icon: 'tag', color: '#6B7280' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Editar Casa'));
    await fireEvent.press(screen.getAllByLabelText('Ícone Casa')[1]);
    await fireEvent.press(screen.getAllByLabelText('Cor Verde')[1]);
    await fireEvent.press(screen.getByLabelText('Salvar categoria Casa'));

    expect(updateCategory).toHaveBeenCalledWith(expect.anything(), 8, 'Casa', {
      icon: 'house', color: '#16A34A',
    });
  });

  it('recarrega a escolha salva nos controles ao reabrir a tela', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 8, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
    ]);
    const first = await render(<CategoriesScreen />);
    await waitFor(() => expect(first.getByText('Casa')).toBeTruthy());
    await first.unmount();

    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Editar Casa'));

    expect(screen.getAllByLabelText('Ícone Casa')[1])
      .toHaveProp('accessibilityState', { selected: true, disabled: false });
    expect(screen.getAllByLabelText('Cor Verde')[1])
      .toHaveProp('accessibilityState', { selected: true, disabled: false });
  });

  it('cancelar edição não salva a aparência alterada', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 8, name: 'Casa', archivedAt: null, icon: 'tag', color: '#6B7280' },
    ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Editar Casa'));
    await fireEvent.press(screen.getAllByLabelText('Ícone Casa')[1]);
    await fireEvent.press(screen.getByLabelText('Cancelar edição de Casa'));

    expect(updateCategory).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Salvar categoria Casa')).toBeNull();
  });
});
