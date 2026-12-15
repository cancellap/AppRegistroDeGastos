import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PanResponder, ScrollView } from 'react-native';
import CategoriesScreen from '@/categorias';
import { archiveCategory, createCategory, getCategories, reorderCategories } from '@/../src/db';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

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
  reorderCategories: jest.fn(),
  updateCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('tela de categorias', () => {
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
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
    await act(async () => {
      await Promise.resolve();
    });
    await fireEvent.press(screen.getByLabelText('Criar categoria'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(createCategory).toHaveBeenCalledWith(expect.anything(), 'Lazer', {
      icon: 'tag',
      color: '#6B7280',
    });
  });

  it('mantém o campo de edição visível ao abrir no teclado', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
        { id: 3, name: 'Treco', archivedAt: null, icon: 'tag', color: '#6B7280' },
      ]);
    const scrollSpy = jest
      .spyOn(ScrollView.prototype, 'scrollToEnd')
      .mockImplementation(() => undefined);
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Treco')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Editar Treco'));

    const input = screen.getByLabelText('Nome da categoria Treco');
    expect(input).toBeTruthy();
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, 'Treco atualizado');
    expect(input.props.value).toBe('Treco atualizado');
    await waitFor(() => expect(scrollSpy).toHaveBeenCalled());
  });

  it('arquiva uma categoria pela tela', async () => {
    jest
      .mocked(getCategories)
      .mockResolvedValue([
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
    await fireEvent.press(screen.getByLabelText('Personalizar aparência'));
    await fireEvent.press(screen.getByLabelText('Ícone Casa'));
    await fireEvent.press(screen.getByLabelText('Cor Verde'));
    await fireEvent.press(screen.getByLabelText('Criar categoria'));

    expect(createCategory).toHaveBeenCalledWith(expect.anything(), 'Casa', {
      icon: 'house',
      color: '#16A34A',
    });
  });

  it('mostra erro ao falhar o salvamento da aparência', async () => {
    jest.mocked(getCategories).mockResolvedValue([]);
    jest
      .mocked(createCategory)
      .mockRejectedValueOnce(new Error('Não foi possível salvar a categoria.'));
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Nenhuma categoria ativa.')).toBeTruthy());

    await fireEvent.press(screen.getByLabelText('Criar categoria'));

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar a categoria.');
  });

  it('reordena categorias ao arrastar o handle acessível', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
      { id: 2, name: 'Lazer', archivedAt: null, icon: 'tag', color: '#6B7280' },
    ]);
    jest.mocked(reorderCategories).mockResolvedValue(undefined);
    jest.spyOn(PanResponder, 'create').mockImplementation(
      (config) =>
        ({
          getInteractionHandle: () => undefined,
          panHandlers: {
            onResponderRelease: config.onPanResponderRelease,
          },
        }) as ReturnType<typeof PanResponder.create>,
    );
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    const handle = screen.getByLabelText('Arrastar Casa');
    await fireEvent(handle, 'responderRelease', {}, { dy: 76 });

    expect(reorderCategories).toHaveBeenCalledWith(expect.anything(), [2, 1]);
    expect(screen.getAllByText(/Casa|Lazer/).map((item) => item.props.children)).toEqual([
      'Lazer',
      'Casa',
    ]);
  });

  it('persiste em sequência dois arrastes iniciados antes de concluir o primeiro', async () => {
    jest.mocked(getCategories).mockResolvedValue([
      { id: 1, name: 'Casa', archivedAt: null, icon: 'house', color: '#16A34A' },
      { id: 2, name: 'Lazer', archivedAt: null, icon: 'tag', color: '#6B7280' },
    ]);
    let resolveFirst!: () => void;
    const firstReorder = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    jest
      .mocked(reorderCategories)
      .mockReturnValueOnce(firstReorder)
      .mockResolvedValueOnce(undefined);
    jest.spyOn(PanResponder, 'create').mockImplementation(
      (config) =>
        ({
          getInteractionHandle: () => undefined,
          panHandlers: {
            onResponderRelease: config.onPanResponderRelease,
          },
        }) as ReturnType<typeof PanResponder.create>,
    );
    const screen = await render(<CategoriesScreen />);
    await waitFor(() => expect(screen.getByText('Casa')).toBeTruthy());

    await act(async () => {
      fireEvent(screen.getByLabelText('Arrastar Casa'), 'responderRelease', {}, { dy: 76 });
    });
    await act(async () => {
      fireEvent(screen.getByLabelText('Arrastar Lazer'), 'responderRelease', {}, { dy: 76 });
    });

    const reorderMock = jest.mocked(reorderCategories);
    expect(reorderMock).toHaveBeenCalledTimes(1);
    resolveFirst();
    await waitFor(() => expect(reorderMock).toHaveBeenCalledTimes(2));
    expect(reorderMock.mock.calls.map((call) => call[1])).toEqual([
      [2, 1],
      [1, 2],
    ]);
  });
});
