import { StyleSheet, View } from 'react-native';

/** Barra de progresso fina; `value` de 0 a 100. */
export function ProgressBar({
  value,
  color,
  trackColor,
  height = 6,
  accessibilityLabel,
}: {
  value: number;
  color: string;
  trackColor: string;
  height?: number;
  accessibilityLabel?: string;
}) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: trackColor }]}
    >
      <View
        style={{
          width: `${width}%`,
          height,
          borderRadius: height / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ track: { overflow: 'hidden' } });
