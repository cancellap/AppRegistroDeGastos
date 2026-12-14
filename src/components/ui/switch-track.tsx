import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

/** Desenho de um interruptor; o Pressable em volta cuida do toque e da acessibilidade. */
export function SwitchTrack({ on }: { on: boolean }) {
  const colors = useTheme();
  return (
    <View
      style={[styles.track, { backgroundColor: on ? colors.data : colors.backgroundSelected }]}
    >
      <View style={[styles.thumb, on && styles.thumbOn]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 50, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  thumbOn: { alignSelf: 'flex-end' },
});
