import { act, fireEvent, render } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { ToastHost } from '@/components/ui/toast-host';
import { errorHaptic, successHaptic } from '@/../src/feedback/haptics';
import { hideToast, showToast, toastDuration, useToastStore } from '@/../src/feedback/toast';

jest.mock('@/../src/feedback/haptics', () => ({
  successHaptic: jest.fn(),
  errorHaptic: jest.fn(),
}));

/** Mostra o aviso e deixa a animação de entrada terminar. */
async function show(input: Parameters<typeof showToast>[0]) {
  await act(async () => {
    showToast(input);
    await jest.advanceTimersByTimeAsync(300);
  });
}

describe('aviso visual (toast)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    // Com "reduzir movimento" o aviso aparece sem animação, então já está visível.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    jest.mocked(successHaptic).mockClear();
    jest.mocked(errorHaptic).mockClear();
  });

  afterEach(async () => {
    await act(async () => hideToast());
    jest.useRealTimers();
  });

  it('mostra a mensagem e o detalhe, e some sozinho', async () => {
    const screen = await render(<ToastHost />);
    expect(screen.queryByTestId('toast')).toBeNull();

    await show({ message: 'Gasto salvo', detail: 'Alimentação já usou 85% do planejado.' });
    expect(screen.getByText('Gasto salvo')).toBeTruthy();
    expect(screen.getByText('Alimentação já usou 85% do planejado.')).toBeTruthy();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(4000);
    });
    expect(screen.queryByText('Gasto salvo')).toBeNull();
  });

  it('vibra no sucesso e no erro, mas não no aviso neutro', () => {
    showToast({ message: 'Salvo' });
    expect(successHaptic).toHaveBeenCalledTimes(1);
    showToast({ type: 'error', message: 'Falhou' });
    expect(errorHaptic).toHaveBeenCalledTimes(1);
    showToast({ type: 'info', message: 'Nada a copiar' });
    showToast({ message: 'Sem vibrar', haptic: false });
    expect(successHaptic).toHaveBeenCalledTimes(1);
    expect(errorHaptic).toHaveBeenCalledTimes(1);
  });

  it('erro é anunciado como alerta', async () => {
    const screen = await render(<ToastHost />);
    await show({ type: 'error', message: 'Não foi possível salvar. Tente novamente.' });
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('o botão de ação roda a ação e fecha o aviso', async () => {
    const undo = jest.fn();
    const screen = await render(<ToastHost />);
    await show({
      type: 'info',
      message: 'Gasto excluído',
      action: {
        label: 'Desfazer',
        accessibilityLabel: 'Desfazer exclusão do gasto',
        onPress: undo,
      },
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Desfazer exclusão do gasto'));
    });
    expect(undo).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().current).toBeNull();
  });

  it('tocar no aviso fecha', async () => {
    const screen = await render(<ToastHost />);
    await show({ message: 'Categoria criada' });
    await act(async () => {
      fireEvent.press(screen.getByTestId('toast'));
    });
    expect(useToastStore.getState().current).toBeNull();
  });

  it('um aviso novo substitui o anterior, e hideToast(id) só fecha o próprio', () => {
    const first = showToast({ message: 'Primeiro' });
    const second = showToast({ message: 'Segundo' });
    expect(useToastStore.getState().current?.message).toBe('Segundo');

    hideToast(first);
    expect(useToastStore.getState().current?.id).toBe(second);

    // O timer do primeiro não fecha o segundo antes da hora.
    jest.advanceTimersByTime(2000);
    expect(useToastStore.getState().current?.id).toBe(second);
    jest.advanceTimersByTime(600);
    expect(useToastStore.getState().current).toBeNull();
  });

  it('dura mais quando há detalhe, erro ou ação', () => {
    expect(toastDuration({})).toBe(2600);
    expect(toastDuration({ detail: 'x' })).toBe(4000);
    expect(toastDuration({ type: 'error' })).toBe(4000);
    expect(toastDuration({ action: { label: 'Desfazer', onPress: () => undefined } })).toBe(5000);
    expect(toastDuration({ duration: 1000 })).toBe(1000);
  });
});
