import { quickLaunchSupported } from './index';

/**
 * Registra quem desenha o widget (Card 11). Roda na entrada do app, antes de
 * qualquer tela, porque o Android chama o widget mesmo com o app fechado.
 */
export function registerQuickLaunchWidget(): void {
  if (!quickLaunchSupported) return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { registerWidgetTaskHandler } =
      require('react-native-android-widget') as typeof import('react-native-android-widget');
    const { quickLaunchWidgetTaskHandler } =
      require('../widgets/task-handler') as typeof import('../widgets/task-handler');
    /* eslint-enable @typescript-eslint/no-require-imports */
    registerWidgetTaskHandler(quickLaunchWidgetTaskHandler);
  } catch {
    // Sem o módulo nativo (ex.: build antigo): o app segue sem widget.
  }
}
