import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import { getCategories, setCategorySavings, updateCategory, restoreCategory } from '@/../src/db';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

// O plugin Babel acessa este utilitário até para cores comuns com propriedade .value.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('../__mocks__/react-native-reanimated'),
  getUseOfValueInStyleWarning: () => 'Aviso de estilo inline do Reanimated.',
}));

jest.mock('@/../src/db', () => ({
  archiveCategory: jest.fn(),
  createCategory: jest.fn(),
  getCategories: jest.fn(),
  getSavingsCategoryIds: jest.fn(async () => new Set<number>()),
  setCategorySavings: jest.fn(),
  updateCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('ações acessíveis da tela de categorias', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  it('renomeia uma categoria pela tela mantendo seu identificador', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 8, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
      ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Editar Casa'));
    });
    await waitFor(() => expect(screen.getByLabelText('Nome da categoria Casa')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Nome da categoria Casa'), 'Moradia');
    await waitFor(() =>
      expect(screen.getByLabelText('Nome da categoria Casa').props.value).toBe('Moradia'),
    );
    await fireEvent.press(screen.getByLabelText('Salvar categoria Casa'));
    await act(async () => {
      await Promise.resolve();
    });

    expect(updateCategory).toHaveBeenCalledWith(expect.anything(), 8, 'Moradia', {
      icon: 'house',
      color: '#16A34A',
    });
  });

  it('restaura uma categoria arquivada pela tela', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 9, name: 'Antiga', archivedAt: '2026-01-01', icon: 'tag', color: '#6B7280' },
      ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Antiga')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Restaurar Antiga'));
    await act(async () => {
      await Promise.resolve();
    });

    expect(restoreCategory).toHaveBeenCalledWith(expect.anything(), 9);
  });

  it('envia as escolhas de ícone e cor ao salvar uma categoria existente', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 8, name: 'Casa', archivedAt: null, icon: 'tag', color: '#6B7280' },
      ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Editar Casa'));
    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cor Verde'));
    await fireEvent.press(screen.getByLabelText('Salvar categoria Casa'));

    expect(updateCategory).toHaveBeenCalledWith(expect.anything(), 8, 'Casa', {
      icon: 'house',
      color: '#16A34A',
    });
  });

  it('recarrega a escolha salva nos controles ao reabrir a tela', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 8, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
      ]);
    const first = await render(<CategoriesScreen />);
    await waitFor(() => expect(first.getByText('Casa')).toBeTruthy());
    await first.unmount();

    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Editar Casa'));

    expect(screen.getByLabelText('Ícone Casa')).toHaveProp('accessibilityState', {
      selected: true,
      disabled: false,
    });
    expect(screen.getByLabelText('Cor Verde')).toHaveProp('accessibilityState', {
      selected: true,
      disabled: false,
    });
  });

  it('cancelar edição não salva a aparência alterada', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 8, name: 'Casa', archivedAt: null, icon: 'tag', color: '#6B7280' },
      ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Editar Casa'));
    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cancelar edição de Casa'));

    expect(updateCategory).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Salvar categoria Casa')).toBeNull();
  });

  it('marca uma categoria como poupança ao salvar a edição', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 8, name: 'Reserva', archivedAt: null, icon: 'tag', color: '#16A34A' },
      ]);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Reserva')).toBeTruthy());

    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Editar Reserva'));
    });
    expect(screen.getByLabelText('Reserva é poupança')).not.toBeChecked();
    await act(async () => {
      await fireEvent.press(screen.getByLabelText('Reserva é poupança'));
    });
    expect(screen.getByLabelText('Reserva é poupança')).toBeChecked();
    await fireEvent.press(screen.getByLabelText('Salvar categoria Reserva'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(setCategorySavings).toHaveBeenCalledWith(expect.anything(), 8, true);
  });
});
