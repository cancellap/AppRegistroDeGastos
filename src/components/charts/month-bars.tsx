import { Pressable, StyleSheet, View } from 'react-native';

import type { MonthHistoryPoint } from '@/../src/db';
import { formatCents } from '@/../src/domain/money';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const SHORT_MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

export function shortMonth(month: string): string {
  return SHORT_MONTHS[Number(month.slice(5, 7)) - 1] ?? month;
}

/**
 * Colunas do total gasto por mês. O mês escolhido fica em destaque (o valor
 * aparece acima do gráfico); tocar em outra coluna troca o mês.
 */
export function MonthBars({
  points,
  selected,
  onSelect,
  height = 140,
}: {
  points: MonthHistoryPoint[];
  selected: string;
  onSelect: (month: string) => void;
  height?: number;
}) {
  const colors = useTheme();
  const max = Math.max(1, ...points.map((point) => point.spentCents));

  return (
    <View style={styles.row}>
      {points.map((point) => {
        const active = point.month === selected;
        const barHeight = point.spentCents > 0 ? Math.max(4, (point.spentCents / max) * height) : 0;
        return (
          <Pressable
            key={point.month}
            onPress={() => onSelect(point.month)}
            accessibilityRole="button"
            accessibilityLabel={`${shortMonth(point.month)} de ${point.month.slice(0, 4)}: ${formatCents(point.spentCents)}`}
            accessibilityState={{ selected: active }}
            style={styles.column}
          >
            <View style={[styles.plot, { height }]}>
              <View
                style={[
                  styles.bar,
                  {
                    height: barHeight,
                    backgroundColor: colors.data,
                    opacity: active ? 1 : 0.32,
                  },
                ]}
              />
            </View>
            <View style={[styles.baseline, { backgroundColor: colors.border }]} />
            <ThemedText
              type={active ? 'smallBold' : 'caption'}
              themeColor={active ? 'text' : 'textSecondary'}
            >
              {shortMonth(point.month)}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  column: { flex: 1, alignItems: 'center', gap: Spacing.one },
  plot: { alignSelf: 'stretch', justifyContent: 'flex-end', alignItems: 'center' },
  bar: {
    width: '62%',
    maxWidth: 36,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  baseline: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth },
});
