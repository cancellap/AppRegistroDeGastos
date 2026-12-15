import { create } from 'zustand';

import type { ReceiptReading } from '@/domain/receipt';

/** Notinha lida, esperando o "Novo gasto" aplicar. A foto fica no cache até salvar ou cancelar. */
export type PendingReceipt = { reading: ReceiptReading; photoUri: string };

type ReceiptState = {
  pending: PendingReceipt | null;
  /** Texto exato que o leitor devolveu na última notinha, para o Diagnóstico. */
  lastText: string | null;
  setPending: (pending: PendingReceipt) => void;
  takePending: () => PendingReceipt | null;
  setLastText: (text: string) => void;
};

export const useReceiptStore = create<ReceiptState>((set, get) => ({
  pending: null,
  lastText: null,
  setPending: (pending) => set({ pending }),
  takePending: () => {
    const { pending } = get();
    if (pending) set({ pending: null });
    return pending;
  },
  setLastText: (lastText) => set({ lastText }),
}));
