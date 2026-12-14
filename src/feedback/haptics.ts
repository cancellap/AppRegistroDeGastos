import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** "Tique" leve de confirmação. Na web, ou se o aparelho não vibrar, não faz nada. */
export function successHaptic(): void {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

/** Vibração curta de erro. Na web, ou se o aparelho não vibrar, não faz nada. */
export function errorHaptic(): void {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}
