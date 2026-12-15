import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { refreshQuickLaunch } from '@/../src/quick-launch';

/**
 * Mantém atalhos do ícone e widget em dia (Card 11): atualiza ao abrir e
 * sempre que o app vai para o segundo plano, o que cobre editar, excluir e
 * arquivar sem espalhar chamadas pelas telas. Não desenha nada.
 */
export function QuickLaunchSync() {
  const db = useSQLiteContext();
  useEffect(() => {
    void refreshQuickLaunch(db);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') void refreshQuickLaunch(db);
    });
    return () => subscription.remove();
  }, [db]);
  return null;
}
