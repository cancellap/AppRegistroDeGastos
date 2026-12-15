import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { deletePhoto } from '@/receipt/reader';
import { useReceiptStore, type PendingReceipt } from '@/receipt/store';

/**
 * Liga o "Novo gasto" à leitura da notinha: ao voltar da tela Ler notinha, entrega
 * a leitura uma vez (`onReceipt`) e guarda a foto para a faixa. A foto é apagada
 * ao limpar (salvar, fechar a faixa ou nova leitura) e ao sair da tela.
 */
export function useReceiptPrefill(onReceipt: (receipt: PendingReceipt) => void) {
  const [receipt, setReceipt] = useState<PendingReceipt | null>(null);
  const current = useRef<PendingReceipt | null>(null);
  const handler = useRef(onReceipt);
  useEffect(() => {
    handler.current = onReceipt;
  });

  const replace = useCallback((next: PendingReceipt | null) => {
    if (current.current && current.current.photoUri !== next?.photoUri) {
      deletePhoto(current.current.photoUri);
    }
    current.current = next;
    setReceipt(next);
  }, []);

  useFocusEffect(
    useCallback(() => {
      const pending = useReceiptStore.getState().takePending();
      if (!pending) return;
      replace(pending);
      handler.current(pending);
    }, [replace]),
  );

  useEffect(() => () => deletePhoto(current.current?.photoUri), []);

  const clear = useCallback(() => replace(null), [replace]);
  return { receipt, clear };
}
