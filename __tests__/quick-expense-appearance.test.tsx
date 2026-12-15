import { act, cleanup, render, waitFor, within } from '@testing-library/react-native';
import HomeScreen from '@/app/lancamento';
import { getActiveCategories, getLastCategoryId } from '@/db';

jest.mock('@/components/back-button', () => ({ BackButton: () => null }));

let mockSearchParams: { month?: string } = {};
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = jest.requireActual<typeof import('react')>('react');
    React.useEffect(() => effect(), [effect]);
  },
  useLocalSearchParams: () => mockSearchParams,
}));

// Substitui somente a ponte nativa, mantendo CategoryIcon e seu mapeamento reais.
jest.mock('expo-symbols', () => ({
  SymbolView: (props: Record<string, unknown>) => {
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    return <View {...props} testID="category-symbol" />;
  },
}));

jest.mock('@/db', () => ({
  getActiveCategories: jest.fn(),
  getLastCategoryId: jest.fn(),
  insertTransaction: jest.fn(),
}));

describe('aparência no lançamento rápido', () => {
  beforeEach(() => {
    jest.mocked(getLastCategoryId).mockResolvedValue(null);
  });
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  it.each([
    [
      'Alimentação',
      'fork.knife',
      '#EA580C',
      { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
    ],
    [
      'Transporte',
      'car',
      '#2563EB',
      { ios: 'car', android: 'directions_car', web: 'directions_car' },
    ],
    ['Casa', 'house', '#16A34A', { ios: 'house', android: 'home', web: 'home' }],
  ] as const)('exibe o ícone e a cor persistidos de %s', async (name, icon, color, symbol) => {
    jest.mocked(getActiveCategories).mockResolvedValue([{ id: 7, name, icon, color }]);

    const screen = await render(<HomeScreen />);
    await waitFor(() => expect(screen.getByLabelText(`Categoria ${name}`)).toBeTruthy());

    const renderedIcon = within(screen.getByLabelText(`Categoria ${name}`)).getByTestId(
      'category-symbol',
      { includeHiddenElements: true },
    );
    expect(renderedIcon.props.name).toEqual(symbol);
    expect(renderedIcon.props.tintColor).toBe(color);
  });

  it('recarrega a aparência alterada quando o lançamento rápido é reaberto', async () => {
    jest
      .mocked(getActiveCategories)
      .mockResolvedValue([{ id: 7, name: 'Casa', icon: 'tag', color: '#6B7280' }]);
    const first = await render(<HomeScreen />);
    await waitFor(() => expect(first.getByLabelText('Categoria Casa')).toBeTruthy());
    await first.unmount();
    jest
      .mocked(getActiveCategories)
      .mockResolvedValue([{ id: 7, name: 'Casa', icon: 'heart', color: '#9333EA' }]);

    const screen = await render(<HomeScreen />);
    await waitFor(() => expect(screen.getByLabelText('Categoria Casa')).toBeTruthy());

    const icon = within(screen.getByLabelText('Categoria Casa')).getByTestId('category-symbol', {
      includeHiddenElements: true,
    });
    expect(icon.props.name).toEqual({ ios: 'heart', android: 'favorite', web: 'favorite' });
    expect(icon.props.tintColor).toBe('#9333EA');
  });

  it('mostra o estado vazio e impede salvar sem categoria', async () => {
    jest.mocked(getActiveCategories).mockResolvedValue([]);
    const screen = await render(<HomeScreen />);

    await waitFor(() =>
      expect(
        screen.getByText('Nenhuma categoria cadastrada. Crie uma categoria para começar.'),
      ).toBeTruthy(),
    );

    expect(screen.getByLabelText('Salvar gasto')).toBeDisabled();
  });

  it('exibe erro acessível quando não consegue carregar a aparência das categorias', async () => {
    jest.mocked(getActiveCategories).mockRejectedValueOnce(new Error('SQLite indisponível'));
    const screen = await render(<HomeScreen />);
    await act(async () => {
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Não foi possível carregar as categorias. Tente novamente.',
      ),
    );
  });
});
