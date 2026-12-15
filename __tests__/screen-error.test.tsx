import { fireEvent, render } from '@testing-library/react-native';

import { ScreenError } from '@/components/screen-error';
import { clearErrorLog, useErrorLogStore } from '@/feedback/error-log';

describe('tela de erro', () => {
  beforeEach(() => clearErrorLog());

  it('avisa que os dados estão salvos, registra o motivo e deixa tentar de novo', async () => {
    const retry = jest.fn(async () => undefined);
    const screen = await render(
      <ScreenError error={new Error('undefined is not a function')} retry={retry} />,
    );

    expect(screen.getByText('Algo deu errado nesta tela')).toBeTruthy();
    expect(useErrorLogStore.getState().entries[0]).toMatchObject({
      where: 'Tela quebrou',
      message: 'undefined is not a function',
    });

    fireEvent.press(screen.getByText('Tentar de novo'));
    expect(retry).toHaveBeenCalled();
  });
});
