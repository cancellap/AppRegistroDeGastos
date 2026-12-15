import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import type { Transaction } from '@/db';
import { formatCents } from '@/domain/money';
import { useTheme } from '@/hooks/use-theme';

type ExpenseSummaryProps = {
  item: Transaction;
  onEdit: () => void;
  onDelete: () => void;
};

/** Um gasto na lista: valor, descrição, etiquetas e botões de editar e excluir. */
export function ExpenseSummary({ item, onEdit, onDelete }: ExpenseSummaryProps) {
  const colors = useTheme();
  const value = formatCents(item.valueCents);

  return (
    <View style={styles.row}>
      <View style={styles.details}>
        <ThemedText type="subtitle" style={styles.amount}>
          {value}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {item.description || `${item.categoryName}${item.categoryArchived ? ' (arquivada)' : ''}`}
        </ThemedText>
        {item.recurrenceId || item.installmentId ? (
          <View style={styles.tags}>
            {item.recurrenceId ? <Tag label="↻ Mensalidade" /> : null}
            {item.installmentId ? <Tag label="÷ Parcela" /> : null}
          </View>
        ) : null}
      </View>
      <IconButton
        icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
        color={colors.textSecondary}
        style={{ backgroundColor: colors.background }}
        onPress={onEdit}
        accessibilityLabel={`Editar gasto de ${value}`}
      />
      <IconButton
        icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
        color={colors.danger}
        style={{ backgroundColor: colors.dangerSoft }}
        onPress={onDelete}
        accessibilityLabel={`Excluir gasto de ${value}`}
      />
    </View>
  );
}

function Tag({ label }: { label: string }) {
  const colors = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: colors.dataSoft }]}>
      <ThemedText type="caption" style={{ color: colors.data }}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  details: { flex: 1, minWidth: 0, gap: Spacing.half },
  amount: { fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', gap: Spacing.one, marginTop: Spacing.one },
  tag: { borderRadius: Radius.pill, paddingHorizontal: Spacing.two, paddingVertical: 2 },
});
