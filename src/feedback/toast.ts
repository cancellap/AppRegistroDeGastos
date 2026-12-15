import { create } from 'zustand';

import { errorHaptic, successHaptic } from './haptics';

/**
 * Aviso visual padrão do app: uma pílula pequena no topo da tela que some
 * sozinha. Só um aviso por vez; um novo substitui o anterior.
 *
 * Use `showToast` de qualquer lugar (telas, handlers, fora do React). O
 * `<ToastHost />` em app/_layout.tsx é quem desenha.
 */

export type ToastType = 'success' | 'error' | 'info';

export type ToastAction = {
  label: string;
  onPress: () => void;
  /** Rótulo lido pelo leitor de tela, se o `label` sozinho for vago. */
  accessibilityLabel?: string;
};

export type ToastInput = {
  message: string;
  /** Segunda linha, menor (ex.: alerta de orçamento depois de salvar). */
  detail?: string | null;
  type?: ToastType;
  action?: ToastAction;
  /** Em ms. Padrão: 2,6 s; com detalhe ou erro, 4 s; com ação, 5 s. */
  duration?: number;
  /** Vibração junto do aviso (sucesso e erro). Padrão: true. */
  haptic?: boolean;
};

export type Toast = {
  id: number;
  message: string;
  detail: string | null;
  type: ToastType;
  action: ToastAction | null;
  duration: number;
};

type ToastState = { current: Toast | null };

export const useToastStore = create<ToastState>(() => ({ current: null }));

let nextId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;

function clearTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

export function toastDuration(
  input: Pick<ToastInput, 'type' | 'detail' | 'action' | 'duration'>,
): number {
  if (input.duration !== undefined) return input.duration;
  if (input.action) return 5000;
  if (input.type === 'error' || input.detail) return 4000;
  return 2600;
}

/** Mostra um aviso e devolve o id dele (para `hideToast(id)`). */
export function showToast(input: ToastInput): number {
  const type = input.type ?? 'success';
  const toast: Toast = {
    id: nextId++,
    message: input.message,
    detail: input.detail ?? null,
    type,
    action: input.action ?? null,
    duration: toastDuration({ ...input, type }),
  };
  clearTimer();
  useToastStore.setState({ current: toast });
  if (input.haptic !== false) {
    if (type === 'success') successHaptic();
    else if (type === 'error') errorHaptic();
  }
  if (toast.duration > 0) {
    timer = setTimeout(() => hideToast(toast.id), toast.duration);
  }
  return toast.id;
}

/** Esconde o aviso. Com `id`, só esconde se ainda for aquele aviso. */
export function hideToast(id?: number): void {
  const current = useToastStore.getState().current;
  if (!current || (id !== undefined && current.id !== id)) return;
  clearTimer();
  useToastStore.setState({ current: null });
}

/** Roda a ação do aviso (ex.: "Desfazer") e fecha o aviso. */
export function pressToastAction(id: number): void {
  const current = useToastStore.getState().current;
  if (!current || current.id !== id || !current.action) return;
  const { onPress } = current.action;
  hideToast(id);
  onPress();
}
