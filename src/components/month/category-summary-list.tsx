import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Radius, Spacing } from '@/constants/theme';
import { usedPercent } from '@/domain/insights';
import { formatCents } from '@/domain/money';
import type { MonthCategorySummary } from '@/domain/month';
import { categoryBudgetStatus } from '@/domain/month-overview';
import { useTheme } from '@/hooks/use-theme';

type CategorySummaryListProps = {
  categories: MonthCategorySummary[];
  onOpenCategory: (categoryId: number) => void;
};

/** Lista "Categorias" da aba Mês: planejado x gasto de cada uma. */
export function CategorySummaryList({ categories, onOpenCategory }: CategorySummaryListProps) {
  return (
    <>
      <ThemedText type="subtitle" style={styles.sectionTitle}>
        Categorias
      </ThemedText>
      <Card style={styles.list}>
        {categories.map((category, index) => (
          <CategorySummaryRow
            key={category.categoryId}
            category={category}
            divider={index > 0}
            onPress={() => onOpenCategory(category.categoryId)}
          />
        ))}
      </Card>
    </>
  );
}

type CategorySummaryRowProps = {
  category: MonthCategorySummary;
  divider: boolean;
  onPress: () => void;
};

function CategorySummaryRow({ category, divider, onPress }: CategorySummaryRowProps) {
  const colors = useTheme();
  const dividerStyle = divider && {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  };
  const accessibilityLabel = `Abrir gastos da categoria ${category.categoryName} no mês`;
  const icon = (
    <View
      style={[
        styles.icon,
        {
          backgroundColor: category.color ? `${category.color}1F` : colors.backgroundSelected,
        },
      ]}
    >
      {category.icon ? (
        <CategoryIcon icon={category.icon} color={category.color ?? ''} size={18} />
      ) : null}
    </View>
  );

  if (category.collapsed) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [styles.row, dividerStyle, pressed && styles.pressed]}
      >
        {icon}
        <ThemedText numberOfLines={1} style={styles.flexShrink}>
          {category.categoryName}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.pushRight}>
          Sem valores no mês
        </ThemedText>
      </Pressable>
    );
  }

  const status = categoryBudgetStatus(category.savings, category.differenceCents);
  const progress = Math.min(100, usedPercent(category.spentCents, category.plannedCents) ?? 0);
  const statusColor = status.over
    ? colors.danger
    : category.savings
      ? colors.success
      : colors.textSecondary;
  const barColor = status.over ? colors.danger : category.savings ? colors.success : colors.data;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.row, styles.rowTop, dividerStyle, pressed && styles.pressed]}
    >
      {icon}
      <View style={styles.body}>
        <View style={styles.header}>
          <ThemedText type="defaultSemiBold" numberOfLines={1} style={styles.flexShrink}>
            {category.categoryName}
          </ThemedText>
          <ThemedText type="smallBold" style={{ color: statusColor }}>
            {status.text}
          </ThemedText>
        </View>
        {category.plannedCents > 0 ? (
          <ProgressBar
            value={progress}
            color={barColor}
            trackColor={status.over ? colors.dangerSoft : colors.dataSoft}
            accessibilityLabel={`${progress}% do planejado usado`}
          />
        ) : null}
        <ThemedText themeColor="textSecondary" type="caption">
          {category.plannedCents > 0
            ? `${formatCents(category.spentCents)} de ${formatCents(category.plannedCents)}`
            : `${formatCents(category.spentCents)} · sem planejado`}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { marginTop: Spacing.two },
  list: { paddingVertical: Spacing.one },
  row: {
    minHeight: 56,
    paddingVertical: Spacing.two + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
  },
  rowTop: { alignItems: 'flex-start' },
  pressed: { opacity: 0.7 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0, gap: Spacing.two - 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  flexShrink: { flexShrink: 1 },
  pushRight: { marginLeft: 'auto' },
});
