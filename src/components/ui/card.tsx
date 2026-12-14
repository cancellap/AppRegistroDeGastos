import { StyleSheet, View, type ViewProps } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Superfície branca arredondada para agrupar conteúdo. */
export function Card({ style, ...rest }: ViewProps) {
  const colors = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.backgroundElement }, style]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.large, padding: Spacing.three },
});
