'use no memo';
import { openDatabaseAsync } from 'expo-sqlite';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { getQuickLaunchData } from '../db/quick-launch';
import { localDateString } from '../domain/date';
import { QuickLaunchWidget, type QuickLaunchWidgetProps } from './quick-launch-widget';

/**
 * Chamado pelo Android quando o widget é adicionado, redimensionado ou na
 * atualização periódica, mesmo com o app fechado. Lê o banco numa conexão
 * própria (sem migrar nada): se o app ainda não foi aberto ou algo falhar, o
 * widget aparece só com o "+ Novo".
 */
export async function quickLaunchWidgetTaskHandler({
  widgetAction,
  renderWidget,
}: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  let props: QuickLaunchWidgetProps = { categories: [], freeToSpendCents: null };
  try {
    const db = await openDatabaseAsync('gastos.db', { useNewConnection: true });
    try {
      const data = await getQuickLaunchData(db, localDateString());
      props = { categories: data.categories, freeToSpendCents: data.freeToSpendCents };
    } finally {
      await db.closeAsync();
    }
  } catch {
    // Sem dados: mostra só o botão de novo gasto.
  }
  renderWidget({
    light: QuickLaunchWidget(props),
    dark: QuickLaunchWidget({ ...props, dark: true }),
  });
}
