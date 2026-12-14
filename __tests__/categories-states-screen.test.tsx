import { cleanup, render, waitFor } from '@testing-library/react-native';
import CategoriesScreen from '@/categorias';
import { getCategories } from '@/../src/db';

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
  updateCategory: jest.fn(),
  restoreCategory: jest.fn(),
}));

describe('estados da tela de categorias', () => {
  afterEach(async () => {
    await cleanup();
    jest.clearAllMocks();
  });

  it('mostra mensagens quando não existem categorias', async () => {
    jest.mocked(getCategories).mockResolvedValue([]);
    const screen = await render(<CategoriesScreen />);

    await waitFor(() => expect(screen.getByText('Nenhuma categoria ativa.')).toBeTruthy());
    expect(screen.getByText('Nenhuma categoria arquivada.')).toBeTruthy();
  });

  it('mostra erro acessível quando falha ao carregar categorias', async () => {
    jest.mocked(getCategories).mockRejectedValue(new Error('falha'));
    const screen = await render(<CategoriesScreen />);

    await waitFor(() => expect(
      screen.getByText('Não foi possível carregar as categorias.'),
    ).toBeTruthy());
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
