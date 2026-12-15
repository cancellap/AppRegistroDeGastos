import { Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import type { BudgetAlert } from '@/domain/insights';
import { useTheme } from '@/hooks/use-theme';

type BudgetAlertsCardProps = {
  alerts: BudgetAlert[];
  onOpenCategory: (categoryId: number) => void;
};

/** Categorias que passaram de 80% do planejado (mostra as 3 mais apertadas). */
export function BudgetAlertsCard({ alerts, onOpenCategory }: BudgetAlertsCardProps) {
  const colors = useTheme();
  if (alerts.length === 0) return null;

  return (
    <Card style={styles.alerts} accessibilityRole="summary">
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: colors.accent }]}>
          <AppIcon
            name={{ ios: 'exclamationmark', android: 'priority_high', web: 'priority_high' }}
            color={colors.onAccent}
            size={16}
          />
        </View>
        <ThemedText type="smallBold" style={styles.flexShrink}>
          {alerts.length === 1
            ? 'Uma categoria perto do limite'
            : `${alerts.length} categorias perto do limite`}
        </ThemedText>
      </View>
      {alerts.slice(0, 3).map((alert) => (
        <Pressable
          key={alert.categoryId}
          onPress={() => onOpenCategory(alert.categoryId)}
          accessibilityRole="button"
          accessibilityLabel={`${alert.categoryName}: ${alert.percent}% do planejado${alert.over ? ', passou do limite' : ''}. Ver gastos`}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <ThemedText type="small" numberOfLines={1} style={styles.flexShrink}>
            {alert.categoryName}
          </ThemedText>
          <ThemedText
            type="smallBold"
            style={[styles.tabular, { color: alert.over ? colors.danger : colors.text }]}
          >
            {alert.over ? `passou · ${alert.percent}%` : `${alert.percent}%`}
          </ThemedText>
        </Pressable>
      ))}
    </Card>
  );
}

const ICON_SIZE = 26;

const styles = StyleSheet.create({
  alerts: { gap: Spacing.one, paddingVertical: Spacing.three - 4 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: ICON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingLeft: ICON_SIZE + Spacing.two,
  },
  pressed: { opacity: 0.7 },
  flexShrink: { flexShrink: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
});
