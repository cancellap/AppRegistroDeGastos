import { act, fireEvent, render } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';

import { OpeningSplash } from '@/components/opening-splash';

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(() => Promise.resolve()),
}));

const HIDDEN = { includeHiddenElements: true };
type View = Awaited<ReturnType<typeof render>>;

async function layOut(screen: View) {
  await fireEvent(screen.getByTestId('opening-splash', HIDDEN), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  // hideAsync resolve + atraso do início.
  await act(async () => {
    await Promise.resolve();
    jest.advanceTimersByTime(100);
  });
}

describe('OpeningSplash', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(SplashScreen.hideAsync).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('esconde a abertura nativa e sai depois de encher as barras', async () => {
    const screen = await render(<OpeningSplash ready reduceMotion={false} />);
    await layOut(screen);
    expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);

    // Barras enchem; depois a abertura esmaece.
    await act(async () => jest.advanceTimersByTime(1000));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.queryByTestId('opening-splash', HIDDEN)).toBeNull();
  });

  it('espera o banco ficar pronto antes de sair', async () => {
    const screen = await render(<OpeningSplash ready={false} reduceMotion={false} />);
    await layOut(screen);
    await act(async () => jest.advanceTimersByTime(5000));
    expect(screen.getByTestId('opening-splash', HIDDEN)).toBeTruthy();

    await screen.rerender(<OpeningSplash ready reduceMotion={false} />);
    await act(async () => jest.advanceTimersByTime(1000));
    expect(screen.queryByTestId('opening-splash', HIDDEN)).toBeNull();
  });

  it('com menos movimento só faz um esmaecer curto', async () => {
    const screen = await render(<OpeningSplash ready reduceMotion />);
    await layOut(screen);
    await act(async () => jest.advanceTimersByTime(200));
    expect(screen.queryByTestId('opening-splash', HIDDEN)).toBeNull();
  });
});
