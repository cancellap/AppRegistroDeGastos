import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import type { Transaction } from '@/db';
import { formatDateForDisplay } from '@/domain/date';
import { formatCents } from '@/domain/money';
import { useTheme } from '@/hooks/use-theme';

const VISIBLE = 5;

type RecentExpensesProps = {
  transactions: Transaction[];
  onSeeAll: () => void;
};

/** "Gastos do mês": os 5 mais recentes e o atalho para ver todos. */
export function RecentExpenses({ transactions, onSeeAll }: RecentExpensesProps) {
  const colors = useTheme();

  return (
    <>
      <View style={styles.sectionHeader}>
        <ThemedText type="subtitle" style={styles.sectionTitle}>
          Gastos do mês
        </ThemedText>
        {transactions.length > 0 ? (
          <Button
            variant="ghost"
            label={
              <ThemedText type="link" style={{ color: colors.data }}>
                Ver todos ({transactions.length})
              </ThemedText>
            }
            accessibilityLabel="Ver todos os gastos do mês"
            onPress={onSeeAll}
          />
        ) : null}
      </View>
      {transactions.length === 0 ? (
        <Card>
          <ThemedText themeColor="textSecondary">Nenhum gasto neste mês.</ThemedText>
        </Card>
      ) : (
        <Card style={styles.list}>
          {transactions.slice(0, VISIBLE).map((transaction, index) => {
            const title = transaction.description || transaction.categoryName;
            const date = formatDateForDisplay(transaction.date);
            const value = formatCents(transaction.valueCents);
            return (
              <View
                key={transaction.id}
                style={[
                  styles.row,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.border,
                  },
                ]}
                accessibilityLabel={`${title}, ${value}, ${date}`}
              >
                <View style={styles.details}>
                  <ThemedText type="defaultSemiBold" numberOfLines={1}>
                    {title}
                  </ThemedText>
                  <ThemedText themeColor="textSecondary" type="caption">
                    {date}
                  </ThemedText>
                </View>
                <ThemedText type="defaultSemiBold" style={styles.amount}>
                  {value}
                </ThemedText>
              </View>
            );
          })}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { marginTop: Spacing.two },
  list: { paddingVertical: Spacing.one },
  row: {
    minHeight: 56,
    paddingVertical: Spacing.two + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
  },
  details: { flex: 1, minWidth: 0, gap: Spacing.half },
  amount: { fontVariant: ['tabular-nums'] },
});
