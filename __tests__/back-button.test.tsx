import { fireEvent, render } from '@testing-library/react-native';

import { BackButton } from '@/components/back-button';

const mockRouter = { canGoBack: jest.fn(), back: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

describe('botão Voltar', () => {
  beforeEach(() => jest.clearAllMocks());

  it('volta para a tela anterior quando há histórico', async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    const screen = await render(<BackButton />);

    fireEvent.press(screen.getByLabelText('Voltar'));

    expect(mockRouter.back).toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('vai para a aba Mês quando a tela foi aberta direto (ex.: link na web)', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    const screen = await render(<BackButton label="Fechar" />);

    fireEvent.press(screen.getByLabelText('Fechar'));

    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
