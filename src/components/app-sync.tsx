import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { syncMonthlySummarySafely } from '@/../src/notifications/monthly-summary';
import { refreshQuickLaunch } from '@/../src/quick-launch';

/**
 * Mantém em dia o que vive fora do app: atalhos do ícone e widget (Card 11)
 * e as notificações do resumo do mês (Card 12). Atualiza ao abrir e sempre
 * que o app vai para o segundo plano, o que cobre lançar, editar, excluir e
 * arquivar sem espalhar chamadas pelas telas. Não desenha nada.
 */
export function AppSync() {
  const db = useSQLiteContext();
  useEffect(() => {
    function sync() {
      void refreshQuickLaunch(db);
      void syncMonthlySummarySafely(db);
    }
    sync();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') sync();
    });
    return () => subscription.remove();
  }, [db]);
  return null;
}
