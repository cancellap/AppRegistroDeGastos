import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { Donut, sliceColor } from '@/components/charts/donut';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import type { DonutSlice } from '@/domain/insights';
import { useTheme } from '@/hooks/use-theme';

type SpendingChartCardProps = {
  slices: DonutSlice[];
  onPress: () => void;
};

/** Rosca com as 3 maiores categorias do mês; abre os gráficos. */
export function SpendingChartCard({ slices, onPress }: SpendingChartCardProps) {
  const colors = useTheme();
  if (slices.length === 0) return null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Ver gráficos do mês"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.backgroundElement },
        pressed && styles.pressed,
      ]}
    >
      <Donut slices={slices} size={84} thickness={12} />
      <View style={styles.legend}>
        <ThemedText type="smallBold">Para onde foi o dinheiro</ThemedText>
        {slices.slice(0, 3).map((slice) => (
          <View key={slice.key} style={styles.legendRow}>
            <View
              style={[styles.swatch, { backgroundColor: sliceColor(slice, colors.textSecondary) }]}
            />
            <ThemedText
              type="caption"
              themeColor="textSecondary"
              numberOfLines={1}
              style={styles.flexShrink}
            >
              {slice.label}
            </ThemedText>
            <ThemedText type="caption" style={styles.percent}>
              {Math.round(slice.share * 100)}%
            </ThemedText>
          </View>
        ))}
      </View>
      <AppIcon
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        color={colors.textSecondary}
        size={18}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.large,
    padding: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  pressed: { opacity: 0.7 },
  legend: { flex: 1, minWidth: 0, gap: Spacing.one },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  flexShrink: { flexShrink: 1 },
  percent: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
});
