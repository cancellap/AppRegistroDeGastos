import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { DonutSlice } from '@/../src/domain/insights';
import { useTheme } from '@/hooks/use-theme';

/** Cor de uma fatia: a da categoria, ou cinza para "Outras". */
export function sliceColor(slice: DonutSlice, fallback: string): string {
  return slice.color ?? fallback;
}

/**
 * Rosca de gastos por categoria: anel fino, 2 px de folga entre as fatias,
 * conteúdo livre no centro (o total).
 */
export function Donut({
  slices,
  size = 180,
  thickness = 22,
  children,
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  children?: React.ReactNode;
}) {
  const colors = useTheme();
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 2 : 0;
  // Onde cada fatia começa no anel.
  const starts = slices.map((_, index) =>
    slices.slice(0, index).reduce((sum, slice) => sum + slice.share * circumference, 0),
  );

  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Gira o anel para a primeira fatia começar no topo. */}
      <Svg width={size} height={size} style={styles.rotated}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={colors.backgroundSelected}
            strokeWidth={thickness}
            fill="none"
          />
          {slices.map((slice, index) => {
            const length = Math.max(0, slice.share * circumference - gap);
            return (
              <Circle
                key={slice.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={sliceColor(slice, colors.textSecondary)}
                strokeWidth={thickness}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-starts[index]}
                fill="none"
              />
            );
          })}
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  rotated: { transform: [{ rotate: '-90deg' }] },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
