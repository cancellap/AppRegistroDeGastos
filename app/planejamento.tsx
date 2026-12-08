import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getActiveCategories,
  getMonth,
  getOrCreateMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
  type Category,
  type MonthlyPlan,
} from '@/../src/db';
import { localDateString } from '@/../src/domain/date';
import { formatCentsForInput, parseCents } from '@/../src/domain/money';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export default function PlanningScreen() {
  const db = useSQLiteContext();
  const { month: monthParam } = useLocalSearchParams<{ month?: string }>();
  const month = typeof monthParam === 'string' ? monthParam : localDateString().slice(0, 7);
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [plan, setPlan] = useState<MonthlyPlan | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [income, setIncome] = useState('');
  const [budgets, setBudgets] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [existing, activeCategories] = await Promise.all([
        getMonth(db, month),
        getActiveCategories(db),
      ]);
      const loaded = existing ?? await getOrCreateMonth(db, month);
      setPlan(loaded);
      setCategories(activeCategories);
      setIncome(formatCentsForInput(loaded.incomeCents));
      setBudgets(Object.fromEntries(activeCategories.map((category) => {
        const amount = loaded.budgets.find((budget) => budget.categoryId === category.id)?.plannedCents ?? 0;
        return [category.id, formatCentsForInput(amount)];
      })));
    } catch {
      setError('Não foi possível carregar o planejamento. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db, month]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  async function save() {
    const incomeCents = parseCents(income);
    const parsedBudgets = categories.map((category) => ({
      categoryId: category.id,
      cents: parseCents(budgets[category.id] ?? '0'),
    }));
    if (incomeCents === null || parsedBudgets.some((budget) => budget.cents === null)) {
      setError('Informe valores válidos, como 1200,00.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await updateMonthlyIncome(db, month, incomeCents);
      for (const budget of parsedBudgets) {
        if (budget.cents !== null) {
          await setMonthlyBudget(db, month, budget.categoryId, budget.cents);
        }
      }
      setMessage('Planejamento salvo.');
      await load();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {loading ? (
          <ActivityIndicator accessibilityLabel="Carregando planejamento" color={colors.text} style={styles.loader} />
        ) : !plan ? (
          <View style={styles.loadError}>
            <ThemedText accessibilityRole="alert" style={styles.error}>
              {error || 'Não foi possível carregar o planejamento.'}
            </ThemedText>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel="Tentar carregar planejamento novamente"
              style={styles.retry}
            >
              <ThemedText>Tentar novamente</ThemedText>
            </Pressable>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="title" style={styles.title}>Planejamento</ThemedText>
            <ThemedText themeColor="textSecondary">{month}</ThemedText>
            <ThemedText style={styles.fieldLabel}>Renda mensal</ThemedText>
            <TextInput
              value={income}
              onChangeText={setIncome}
              keyboardType="decimal-pad"
              accessibilityLabel="Renda mensal"
              style={[styles.input, { color: colors.text, borderColor: colors.textSecondary }]}
            />
            <ThemedText type="subtitle" style={styles.sectionTitle}>Planejado por categoria</ThemedText>
            {categories.length === 0 ? (
              <ThemedText themeColor="textSecondary">Nenhuma categoria ativa. Crie uma em Categorias.</ThemedText>
            ) : categories.map((category) => (
              <View key={category.id} style={styles.budgetRow}>
                <ThemedText style={styles.categoryName}>{category.name}</ThemedText>
                <TextInput
                  value={budgets[category.id] ?? '0,00'}
                  onChangeText={(value) => setBudgets((current) => ({ ...current, [category.id]: value }))}
                  keyboardType="decimal-pad"
                  accessibilityLabel={`Planejado para ${category.name}`}
                  style={[styles.budgetInput, { color: colors.text, borderColor: colors.textSecondary }]}
                />
              </View>
            ))}
            {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
            {message ? <ThemedText accessibilityLiveRegion="polite" style={styles.success}>{message}</ThemedText> : null}
            <Pressable
              onPress={() => void save()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Salvar planejamento"
              style={[styles.saveButton, { backgroundColor: colors.text }, saving && styles.disabled]}
            >
              <ThemedText style={{ color: colors.background }}>{saving ? 'Salvando…' : 'Salvar'}</ThemedText>
            </Pressable>
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: Spacing.five, gap: Spacing.two },
  title: { fontSize: 34, lineHeight: 40 },
  fieldLabel: { marginTop: Spacing.three },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 18 },
  sectionTitle: { fontSize: 22, lineHeight: 28, marginTop: Spacing.three },
  budgetRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  categoryName: { flex: 1 },
  budgetInput: { width: 120, minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: Spacing.two, textAlign: 'right' },
  loader: { flex: 1 },
  loadError: { flex: 1, padding: Spacing.four, justifyContent: 'center', gap: Spacing.two },
  retry: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: Spacing.two },
  saveButton: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.three },
  error: { color: '#c62828' },
  success: { color: '#18794e' },
  disabled: { opacity: 0.5 },
});
