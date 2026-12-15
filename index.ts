// Entrada do app: o Expo Router e, no Android, o widget da tela inicial.
import 'expo-router/entry';

import { registerQuickLaunchWidget } from './src/quick-launch/register';

registerQuickLaunchWidget();
