import { create } from 'zustand';

type AppLockState = {
  /** O bloqueio com digital está ligado (preferência salva). */
  enabled: boolean;
  /** A tela de bloqueio está cobrindo o app. */
  locked: boolean;
  /** Ao abrir o app: ligado já começa bloqueado. */
  start: (enabled: boolean) => void;
  setEnabled: (enabled: boolean) => void;
  lock: () => void;
  unlock: () => void;
};

export const useAppLockStore = create<AppLockState>((set) => ({
  enabled: false,
  locked: false,
  start: (enabled) => set({ enabled, locked: enabled }),
  setEnabled: (enabled) => set((state) => ({ enabled, locked: enabled ? state.locked : false })),
  lock: () => set((state) => (state.enabled ? { locked: true } : state)),
  unlock: () => set({ locked: false }),
}));
