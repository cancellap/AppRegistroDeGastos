import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  deleteTransaction,
  getActiveCategories,
  getTransactions,
  getTransactionsForMonth,
  updateTransaction,
  type Category,
  type Transaction,
} from '@/../src/db';
import { formatDateForDisplay, isValidDateString } from '@/../src/domain/date';
import {
  formatCents,
  formatCentsForInput,
  isPositiveCents,
  parseCents,
} from '@/../src/domain/money';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

type EditState = {
  id: number;
  value: string;
  date: string;
  categoryId: number;
};

function groupByDate(items: Transaction[]): [string, Transaction[]][] {
  const groups = new Map<string, Transaction[]>();
  for (const item of items) groups.set(item.date, [...(groups.get(item.date) ?? []), item]);
  return [...groups.entries()];
}

export default function ExpensesScreen() {
  const db = useSQLiteContext();
  const { month, categoryId } = useLocalSearchParams<{ month?: string; categoryId?: string }>();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [items, setItems] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const focusedRef = useRef(false);

  const load = useCallback(async () => {
    if (!focusedRef.current) return;
    setError('');
    try {
      const [loadedItems, activeCategories] = await Promise.all([
        typeof month === 'string'
          ? getTransactionsForMonth(db, month)
          : getTransactions(db),
        getActiveCategories(db),
      ]);
      if (focusedRef.current) {
        const selectedCategoryId = typeof categoryId === 'string' ? Number(categoryId) : null;
        setItems(selectedCategoryId !== null && Number.isSafeInteger(selectedCategoryId)
          ? loadedItems.filter((item) => item.categoryId === selectedCategoryId)
          : loadedItems);
        setCategories(activeCategories);
      }
    } catch {
      if (focusedRef.current) {
        setError('Não foi possível carregar os gastos. Tente novamente.');
      }
    } finally {
      if (focusedRef.current) setLoading(false);
    }
  }, [db, month, categoryId]);

  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    void load();
    return () => {
      focusedRef.current = false;
    };
  }, [load]));

  function startEdit(item: Transaction) {
    setError('');
    setEdit({
      id: item.id,
      value: formatCentsForInput(item.valueCents),
      date: item.date,
      categoryId: item.categoryId,
    });
  }

  async function saveEdit() {
    if (!edit) return;
    const cents = parseCents(edit.value);
    if (!isPositiveCents(cents)) {
      setError('Digite um valor válido, como 12,34.');
      return;
    }
    if (!isValidDateString(edit.date)) {
      setError('Digite a data no formato AAAA-MM-DD.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateTransaction(db, edit.id, cents, edit.categoryId, edit.date);
      setEdit(null);
      await load();
    } catch {
      setError('Não foi possível editar o gasto. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  function askDelete(item: Transaction) {
    Alert.alert(
      'Excluir gasto?',
      `${formatCents(item.valueCents)} em ${formatDateForDisplay(item.date)}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => void (async () => {
            try {
              await deleteTransaction(db, item.id);
              await load();
            } catch {
              setError('Não foi possível excluir o gasto. Tente novamente.');
            }
          })(),
        },
      ],
    );
  }

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Carregando gastos" style={styles.loader} color={colors.text} />;
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="title">Gastos</ThemedText>
          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {items.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              Nenhum gasto lançado ainda.
            </ThemedText>
          ) : groupByDate(items).map(([date, dayItems]) => (
            <View key={date} style={styles.group}>
              <ThemedText type="subtitle">{formatDateForDisplay(date)}</ThemedText>
              {dayItems.map((item) => (
                <View key={item.id} style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                  {edit?.id === item.id ? (
                    <>
                      <TextInput
                        value={edit.value}
                        onChangeText={(value) => setEdit({ ...edit, value })}
                        keyboardType="decimal-pad"
                        accessibilityLabel="Valor do gasto em edição"
                        style={[styles.input, { color: colors.text, borderColor: colors.textSecondary }]}
                      />
                      <TextInput
                        value={edit.date}
                        onChangeText={(date) => setEdit({ ...edit, date })}
                        keyboardType="numbers-and-punctuation"
                        accessibilityLabel="Data do gasto em edição"
                        style={[styles.input, { color: colors.text, borderColor: colors.textSecondary }]}
                      />
                      <View style={styles.categoryList}>
                        {[
                          ...categories,
                          ...(categories.some((category) => category.id === item.categoryId)
                            ? []
                            : [{ id: item.categoryId, name: `${item.categoryName} (arquivada)`, icon: 'tag', color: '#6B7280' }]),
                        ].map((category) => (
                          <Pressable
                            key={category.id}
                            onPress={() => setEdit({ ...edit, categoryId: category.id })}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: category.id === edit.categoryId }}
                            accessibilityLabel={`Categoria ${category.name}`}
                            style={[styles.category, {
                              backgroundColor: category.id === edit.categoryId
                                ? colors.backgroundSelected : colors.background,
                            }]}
                          >
                            <ThemedText>{category.name}</ThemedText>
                          </Pressable>
                        ))}
                      </View>
                      <View style={styles.actions}>
                        <Pressable onPress={() => setEdit(null)} accessibilityRole="button" accessibilityLabel="Cancelar edição" style={styles.action}>
                          <ThemedText>Cancelar</ThemedText>
                        </Pressable>
                        <Pressable onPress={() => void saveEdit()} disabled={saving} accessibilityRole="button" accessibilityLabel="Salvar edição" style={styles.action}>
                          <ThemedText>{saving ? 'Salvando…' : 'Salvar'}</ThemedText>
                        </Pressable>
                      </View>
                    </>
                  ) : (
                    <View style={styles.row}>
                      <View style={styles.details}>
                        <ThemedText type="subtitle">{formatCents(item.valueCents)}</ThemedText>
                        <ThemedText themeColor="textSecondary">
                          {item.categoryName}{item.categoryArchived ? ' (arquivada)' : ''}
                        </ThemedText>
                      </View>
                      <Pressable onPress={() => startEdit(item)} accessibilityRole="button" accessibilityLabel={`Editar gasto de ${formatCents(item.valueCents)}`} style={styles.iconAction}>
                        <ThemedText>Editar</ThemedText>
                      </Pressable>
                      <Pressable onPress={() => askDelete(item)} accessibilityRole="button" accessibilityLabel={`Excluir gasto de ${formatCents(item.valueCents)}`} style={styles.iconAction}>
                        <ThemedText>Excluir</ThemedText>
                      </Pressable>
                    </View>
                  )}
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  loader: { flex: 1 },
  empty: { marginTop: Spacing.four },
  error: { color: '#c62828' },
  group: { gap: Spacing.two },
  card: { borderRadius: 12, padding: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  details: { flex: 1, gap: Spacing.one },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 8, padding: Spacing.two, marginBottom: Spacing.two },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  category: { minHeight: 44, paddingHorizontal: Spacing.two, justifyContent: 'center', borderRadius: 20 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, marginTop: Spacing.two },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  iconAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.one },
});
