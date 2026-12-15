import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as QuickActions from 'expo-quick-actions';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { getQuickLaunchData, type QuickLaunchData } from '../db/quick-launch';
import { localDateString } from '../domain/date';
import { launchHref } from '../domain/quick-launch';
import { reportError } from '../feedback/error-log';

/**
 * Atalhos do ícone e widget (Card 11). Nada aqui pode impedir o app de
 * funcionar: no Expo Go os módulos nativos não existem e tudo vira no-op.
 */

/** Widget e atalhos só existem no APK (no Expo Go não há o código nativo). */
export const quickLaunchSupported =
  Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

type WidgetModule = typeof import('react-native-android-widget');
type WidgetView = typeof import('../widgets/quick-launch-widget');

function loadWidget(): { lib: WidgetModule; view: WidgetView } | null {
  if (!quickLaunchSupported) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    return {
      lib: require('react-native-android-widget') as WidgetModule,
      view: require('../widgets/quick-launch-widget') as WidgetView,
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  } catch (error) {
    reportError('Widget: carregar', error);
    return null;
  }
}

export function shortcutItems(data: QuickLaunchData): QuickActions.Action[] {
  return [
    { id: 'novo-gasto', title: 'Novo gasto', icon: 'shortcut_add', params: { href: launchHref() } },
    ...data.categories.map((category) => ({
      id: `categoria-${category.id}`,
      title: category.name,
      icon: 'shortcut_category',
      params: { href: launchHref(category.id) },
    })),
  ];
}

/**
 * Atualiza atalhos e widget com as categorias mais usadas e o "Livre para
 * gastar". Chamada ao abrir o app, ao salvar um gasto e ao sair do app
 * (cobre editar, excluir e arquivar). Erros só vão para o Diagnóstico.
 */
export async function refreshQuickLaunch(db: SQLiteDatabase): Promise<void> {
  if (!quickLaunchSupported) return;
  try {
    const data = await getQuickLaunchData(db, localDateString());
    await QuickActions.setItems(shortcutItems(data));
    const widget = loadWidget();
    if (!widget) return;
    const props = {
      categories: data.categories,
      freeToSpendCents: data.freeToSpendCents,
    };
    await widget.lib.requestWidgetUpdate({
      widgetName: widget.view.QUICK_LAUNCH_WIDGET,
      renderWidget: () => ({
        light: widget.view.QuickLaunchWidget(props),
        dark: widget.view.QuickLaunchWidget({ ...props, dark: true }),
      }),
    });
  } catch (error) {
    reportError('Atalhos e widget: atualizar', error);
  }
}

/** Pede ao Android para pôr o widget na tela inicial. false se não der. */
export async function pinQuickLaunchWidget(): Promise<boolean> {
  const widget = loadWidget();
  if (!widget) return false;
  try {
    return await widget.lib.requestPinWidget({ widgetName: widget.view.QUICK_LAUNCH_WIDGET });
  } catch (error) {
    reportError('Widget: adicionar à tela inicial', error);
    return false;
  }
}

/**
 * Tocar num atalho do ícone abre a rota dele, com o app fechado ou aberto.
 * `open` devolve false enquanto o app ainda não pode navegar; tenta de novo
 * quando a função mudar (mesmo padrão do lembrete diário).
 */
export function useQuickActionTap(open: (href: string) => boolean): void {
  const pending = useRef<string | null>(null);
  const initialSeen = useRef(false);
  useEffect(() => {
    if (!initialSeen.current) {
      initialSeen.current = true;
      const initialHref = QuickActions.initial?.params?.href;
      if (typeof initialHref === 'string') pending.current = initialHref;
    }
    const subscription = QuickActions.addListener((action) => {
      const href = action.params?.href;
      if (typeof href !== 'string') return;
      pending.current = href;
      if (open(href)) pending.current = null;
    });
    if (pending.current && open(pending.current)) pending.current = null;
    return () => subscription.remove();
  }, [open]);
}
