import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  copyPlanFromPreviousMonth,
  getCategories,
  getMonth,
  getOrCreateMonth,
  previewMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
  type ManagedCategory,
  type MonthlyPlan,
} from '@/../src/db';
import { localDateString } from '@/../src/domain/date';
import { formatCentsForInput, parseCents } from '@/../src/domain/money';
import { fieldStyles } from '@/components/ui/field-styles';
import { MoneyInput } from '@/components/ui/money-input';
import { Colors, MaxContentWidth, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { showToast } from '@/../src/feedback/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { reportError } from '@/../src/feedback/error-log';

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function monthTitle(month: string): string {
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
  if (!name) return month;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`;
}

export default function PlanningScreen() {
  const db = useSQLiteContext();
  const { month: monthParam } = useLocalSearchParams<{ month?: string }>();
  const month = typeof monthParam === 'string' ? monthParam : localDateString().slice(0, 7);
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [plan, setPlan] = useState<MonthlyPlan | null>(null);
  const [categories, setCategories] = useState<ManagedCategory[]>([]);
  const [income, setIncome] = useState('');
  const [budgets, setBudgets] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [existing, allCategories] = await Promise.all([getMonth(db, month), getCategories(db)]);
      // Mês futuro abre como prévia; ele só é criado ao salvar.
      const loaded =
        existing ??
        (month > localDateString().slice(0, 7)
          ? (await previewMonth(db, month)).plan
          : await getOrCreateMonth(db, month));
      // Arquivadas aparecem só se ainda têm planejado neste mês, para poder zerar.
      const activeCategories = allCategories.filter(
        (category) =>
          !category.archivedAt ||
          loaded.budgets.some(
            (budget) => budget.categoryId === category.id && budget.plannedCents > 0,
          ),
      );
      setPlan(loaded);
      setCategories(activeCategories);
      setIncome(formatCentsForInput(loaded.incomeCents));
      setBudgets(
        Object.fromEntries(
          activeCategories.map((category) => {
            const amount =
              loaded.budgets.find((budget) => budget.categoryId === category.id)?.plannedCents ?? 0;
            return [category.id, formatCentsForInput(amount)];
          }),
        ),
      );
    } catch (cause) {
      reportError('Planejamento: carregar', cause);
      setError('Não foi possível carregar o planejamento. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db, month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function copyPrevious() {
    setSaving(true);
    setError('');
    try {
      const source = await copyPlanFromPreviousMonth(db, month);
      await load();
      showToast(
        source
          ? { message: `Renda e planejado copiados de ${monthTitle(source).toLowerCase()}` }
          : { type: 'info', message: 'Não há mês anterior para copiar' },
      );
    } catch (cause) {
      reportError('Planejamento: copiar mês anterior', cause);
      showToast({
        type: 'error',
        message: 'Não foi possível copiar do mês anterior. Tente novamente.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const incomeCents = parseCents(income || '0');
    const parsedBudgets = categories.map((category) => ({
      categoryId: category.id,
      cents: parseCents(budgets[category.id] || '0'),
    }));
    if (incomeCents === null || parsedBudgets.some((budget) => budget.cents === null)) {
      setError('Informe valores válidos, como 1200,00.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateMonthlyIncome(db, month, incomeCents);
      for (const budget of parsedBudgets) {
        if (budget.cents !== null) {
          await setMonthlyBudget(db, month, budget.categoryId, budget.cents);
        }
      }
      showToast({ message: 'Planejamento salvo' });
      await load();
    } catch (cause) {
      reportError('Planejamento: salvar', cause);
      showToast({ type: 'error', message: 'Não foi possível salvar. Tente novamente.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {loading && !plan ? (
          <ActivityIndicator
            accessibilityLabel="Carregando planejamento"
            color={colors.text}
            style={styles.loader}
          />
        ) : !plan ? (
          <View style={styles.loadError}>
            <ThemedText accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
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
            <BackButton />
            <ThemedText type="title" style={styles.title}>
              Planejamento
            </ThemedText>
            <ThemedText themeColor="textSecondary">{monthTitle(month)}</ThemedText>
            <Pressable
              onPress={() => void copyPrevious()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Copiar renda e planejado do mês anterior"
              style={[
                styles.copyButton,
                { backgroundColor: colors.backgroundElement },
                saving && styles.disabled,
              ]}
            >
              <ThemedText type="smallBold">Copiar do mês anterior</ThemedText>
            </Pressable>
            <ThemedText type="smallBold" style={styles.fieldLabel}>
              Renda mensal
            </ThemedText>
            <MoneyInput
              value={income}
              onChangeText={setIncome}
              accessibilityLabel="Renda mensal"
              style={[
                fieldStyles.input,
                styles.input,
                { color: colors.text, backgroundColor: colors.backgroundElement },
              ]}
            />
            <ThemedText type="subtitle" style={styles.sectionTitle}>
              Planejado por categoria
            </ThemedText>
            {categories.length === 0 ? (
              <ThemedText themeColor="textSecondary">
                Nenhuma categoria ativa. Crie uma em Categorias.
              </ThemedText>
            ) : (
              categories.map((category) => (
                <View key={category.id} style={styles.budgetRow}>
                  <View style={[styles.iconTile, { backgroundColor: `${category.color}1F` }]}>
                    <CategoryIcon icon={category.icon} color={category.color} size={18} />
                  </View>
                  <ThemedText style={styles.categoryName} numberOfLines={1}>
                    {category.name}
                    {category.archivedAt ? ' (arquivada)' : ''}
                  </ThemedText>
                  <MoneyInput
                    value={budgets[category.id] ?? ''}
                    onChangeText={(value) =>
                      setBudgets((current) => ({ ...current, [category.id]: value }))
                    }
                    accessibilityLabel={`Planejado para ${category.name}`}
                    style={[
                      fieldStyles.input,
                      styles.budgetInput,
                      { color: colors.text, backgroundColor: colors.backgroundElement },
                    ]}
                  />
                </View>
              ))
            )}
            {error ? (
              <ThemedText
                accessibilityRole="alert"
                style={[styles.error, { color: colors.danger }]}
              >
                {error}
              </ThemedText>
            ) : null}
            <Pressable
              onPress={() => void save()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Salvar planejamento"
              style={[
                styles.saveButton,
                { backgroundColor: colors.primary },
                saving && styles.disabled,
              ]}
            >
              <ThemedText style={{ color: colors.onPrimary }}>
                {saving ? 'Salvando…' : 'Salvar'}
              </ThemedText>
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
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingBottom: Spacing.five,
    gap: Spacing.two,
  },
  title: { marginTop: Spacing.three },
  fieldLabel: { marginTop: Spacing.three },
  input: { fontSize: 18, fontVariant: ['tabular-nums'] },
  sectionTitle: { marginTop: Spacing.four },
  budgetRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4 },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: { flex: 1, minWidth: 0 },
  budgetInput: { width: 128, textAlign: 'right', fontVariant: ['tabular-nums'] },
  loader: { flex: 1 },
  loadError: { flex: 1, padding: Spacing.four, justifyContent: 'center', gap: Spacing.two },
  retry: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
  },
  copyButton: {
    minHeight: 44,
    alignSelf: 'flex-start',
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    marginTop: Spacing.two,
  },
  saveButton: {
    minHeight: 56,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.three,
  },
  error: {},
  disabled: { opacity: 0.5 },
});
