import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  endRecurringExpense,
  getActiveCategories,
  getRecurringExpenses,
  pauseRecurringExpense,
  resumeRecurringExpense,
  updateRecurringExpense,
  type Category,
  type RecurringExpense,
  type RecurringStatus,
} from '@/../src/db';
import { localDateString } from '@/../src/domain/date';
import {
  formatCents,
  formatCentsForInput,
  isPositiveCents,
  parseCents,
} from '@/../src/domain/money';
import { monthFromDate } from '@/../src/domain/month';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { showToast } from '@/../src/feedback/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { fieldStyles } from '@/components/ui/field-styles';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Colors,
  FontFamily,
  MaxContentWidth,
  Radius,
  ScreenPadding,
  Spacing,
} from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { reportError } from '@/../src/feedback/error-log';

const SECTIONS: { status: RecurringStatus; title: string }[] = [
  { status: 'active', title: 'Ativas' },
  { status: 'paused', title: 'Pausadas' },
  { status: 'ended', title: 'Encerradas' },
];

type Draft = {
  id: number;
  value: string;
  description: string;
  day: string;
  categoryId: number;
};

function recurrenceName(item: RecurringExpense): string {
  return item.description || item.categoryName;
}

function dayLabel(day: number): string {
  return day > 28 ? `Todo dia ${day} (ou o último)` : `Todo dia ${day}`;
}

export default function RecurringExpensesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [items, setItems] = useState<RecurringExpense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmEndId, setConfirmEndId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [loaded, active] = await Promise.all([
        getRecurringExpenses(db),
        getActiveCategories(db),
      ]);
      setItems(loaded);
      setCategories(active);
    } catch (cause) {
      reportError('Mensalidades: carregar', cause);
      setError('Não foi possível carregar as mensalidades. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function run(action: () => Promise<void>, success: string, detail?: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      showToast({ message: success, detail });
      setConfirmEndId(null);
      await load();
    } catch (cause) {
      reportError('Mensalidades: salvar', cause);
      showToast({ type: 'error', message: 'Não foi possível salvar. Tente novamente.' });
    } finally {
      setBusy(false);
    }
  }

  function openEdit(item: RecurringExpense) {
    setConfirmEndId(null);
    setError('');
    if (draft?.id === item.id) {
      setDraft(null);
      return;
    }
    setDraft({
      id: item.id,
      value: formatCentsForInput(item.valueCents),
      description: item.description ?? '',
      day: String(item.day),
      categoryId: item.categoryId,
    });
  }

  async function saveDraft() {
    if (!draft) return;
    const cents = parseCents(draft.value);
    if (!isPositiveCents(cents)) {
      setError('Digite um valor válido, como 39,90.');
      return;
    }
    const day = Number(draft.day);
    if (!/^\d{1,2}$/.test(draft.day.trim()) || day < 1 || day > 31) {
      setError('O dia deve ser de 1 a 31.');
      return;
    }
    await run(
      async () => {
        await updateRecurringExpense(db, draft.id, {
          valueCents: cents,
          categoryId: draft.categoryId,
          day,
          description: draft.description,
        });
        setDraft(null);
      },
      'Mensalidade atualizada',
      'Vale a partir do próximo lançamento.',
    );
  }

  const active = items.filter((item) => item.status === 'active');
  const monthlyTotal = active.reduce((total, item) => total + item.valueCents, 0);

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator
          accessibilityLabel="Carregando mensalidades"
          color={colors.text}
          style={styles.loader}
        />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.safeArea}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <BackButton />
            <ThemedText type="title" style={styles.title}>
              Mensalidades
            </ThemedText>

            <View style={[styles.hero, { backgroundColor: colors.backgroundElement }]}>
              <ThemedText themeColor="textSecondary">Fixos por mês</ThemedText>
              <ThemedText
                style={styles.heroValue}
                accessibilityLabel={`Total das mensalidades ativas ${formatCents(monthlyTotal)}`}
              >
                {formatCents(monthlyTotal)}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {active.length === 1
                  ? '1 mensalidade ativa'
                  : `${active.length} mensalidades ativas`}
                {' · lançadas sozinhas no início de cada mês'}
              </ThemedText>
            </View>

            {error ? (
              <ThemedText
                accessibilityRole="alert"
                style={[styles.error, { color: colors.danger }]}
              >
                {error}
              </ThemedText>
            ) : null}

            {items.length === 0 ? (
              <View style={[styles.empty, { backgroundColor: colors.backgroundElement }]}>
                <ThemedText type="smallBold">Nenhuma mensalidade ainda</ThemedText>
                <ThemedText themeColor="textSecondary">
                  Ao lançar uma assinatura ou conta fixa, ligue “Repetir todo mês”. Ela aparece aqui
                  e é lançada sozinha nos próximos meses.
                </ThemedText>
                <Pressable
                  onPress={() => router.push('/lancamento' as never)}
                  accessibilityRole="button"
                  accessibilityLabel="Lançar um gasto"
                  style={[styles.primary, { backgroundColor: colors.primary }]}
                >
                  <ThemedText style={{ color: colors.onPrimary }}>Lançar um gasto</ThemedText>
                </Pressable>
              </View>
            ) : null}

            {SECTIONS.map((section) => {
              const sectionItems = items.filter((item) => item.status === section.status);
              if (sectionItems.length === 0) return null;
              return (
                <View key={section.status} style={styles.section}>
                  <ThemedText
                    type="smallBold"
                    themeColor="textSecondary"
                    style={styles.sectionTitle}
                  >
                    {section.title.toUpperCase()}
                  </ThemedText>
                  {sectionItems.map((item) => {
                    const editing = draft?.id === item.id;
                    const inactive = item.status !== 'active';
                    return (
                      <View
                        key={item.id}
                        style={[
                          styles.card,
                          { backgroundColor: colors.backgroundElement },
                          inactive && styles.inactive,
                        ]}
                      >
                        <Pressable
                          onPress={() => openEdit(item)}
                          disabled={item.status === 'ended'}
                          accessibilityRole="button"
                          accessibilityLabel={`${recurrenceName(item)}, ${formatCents(item.valueCents)}, ${dayLabel(item.day)}. ${
                            item.status === 'ended'
                              ? 'Encerrada.'
                              : item.status === 'paused'
                                ? 'Pausada. Tocar para editar.'
                                : 'Tocar para editar.'
                          }`}
                          style={styles.cardRow}
                        >
                          <View style={[styles.iconBubble, { backgroundColor: colors.background }]}>
                            <CategoryIcon icon={item.icon} color={item.color} size={20} />
                          </View>
                          <View style={styles.cardText}>
                            <ThemedText type="smallBold" numberOfLines={1}>
                              {recurrenceName(item)}
                            </ThemedText>
                            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                              {dayLabel(item.day)} · {item.categoryName}
                              {item.categoryArchived ? ' (arquivada)' : ''}
                            </ThemedText>
                          </View>
                          <View style={styles.cardValue}>
                            <ThemedText type="smallBold">{formatCents(item.valueCents)}</ThemedText>
                            {item.status === 'paused' ? (
                              <ThemedText type="small" themeColor="textSecondary">
                                ⏸ Pausada
                              </ThemedText>
                            ) : item.status === 'ended' ? (
                              <ThemedText type="small" themeColor="textSecondary">
                                ■ Encerrada
                              </ThemedText>
                            ) : null}
                          </View>
                        </Pressable>

                        {item.categoryArchived && item.status === 'active' ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            A categoria está arquivada: escolha outra para voltar a lançar.
                          </ThemedText>
                        ) : null}

                        {editing && draft ? (
                          <View style={styles.editor}>
                            <View style={styles.editorRow}>
                              <View style={styles.editorField}>
                                <ThemedText type="small" themeColor="textSecondary">
                                  Valor
                                </ThemedText>
                                <MoneyInput
                                  value={draft.value}
                                  onChangeText={(value) => setDraft({ ...draft, value })}
                                  accessibilityLabel="Valor da mensalidade"
                                  style={[
                                    fieldStyles.input,
                                    styles.input,
                                    { color: colors.text, backgroundColor: colors.background },
                                  ]}
                                />
                              </View>
                              <View style={styles.dayField}>
                                <ThemedText type="small" themeColor="textSecondary">
                                  Dia
                                </ThemedText>
                                <TextInput
                                  value={draft.day}
                                  onChangeText={(day) => setDraft({ ...draft, day })}
                                  keyboardType="number-pad"
                                  maxLength={2}
                                  accessibilityLabel="Dia do mês da mensalidade"
                                  style={[
                                    fieldStyles.input,
                                    styles.input,
                                    { color: colors.text, backgroundColor: colors.background },
                                  ]}
                                />
                              </View>
                            </View>
                            <ThemedText type="small" themeColor="textSecondary">
                              Descrição
                            </ThemedText>
                            <TextInput
                              value={draft.description}
                              onChangeText={(description) => setDraft({ ...draft, description })}
                              placeholder={item.categoryName}
                              placeholderTextColor={colors.textSecondary}
                              accessibilityLabel="Descrição da mensalidade"
                              style={[
                                fieldStyles.input,
                                styles.input,
                                { color: colors.text, backgroundColor: colors.background },
                              ]}
                            />
                            <ThemedText type="small" themeColor="textSecondary">
                              Categoria
                            </ThemedText>
                            <View style={styles.chips}>
                              {categories.map((category) => {
                                const selected = category.id === draft.categoryId;
                                return (
                                  <Pressable
                                    key={category.id}
                                    onPress={() => setDraft({ ...draft, categoryId: category.id })}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                    accessibilityLabel={`Categoria ${category.name}`}
                                    style={[
                                      styles.chip,
                                      {
                                        backgroundColor: selected
                                          ? colors.accent
                                          : colors.background,
                                      },
                                    ]}
                                  >
                                    <CategoryIcon
                                      icon={category.icon}
                                      color={category.color}
                                      size={16}
                                    />
                                    <ThemedText
                                      type={selected ? 'smallBold' : 'small'}
                                      style={selected ? { color: colors.onAccent } : undefined}
                                    >
                                      {category.name}
                                    </ThemedText>
                                  </Pressable>
                                );
                              })}
                            </View>
                            <ThemedText type="small" themeColor="textSecondary">
                              As mudanças valem para os próximos meses. Gastos já lançados não
                              mudam.
                            </ThemedText>
                            <Pressable
                              onPress={() => void saveDraft()}
                              disabled={busy}
                              accessibilityRole="button"
                              accessibilityLabel="Salvar mensalidade"
                              style={[
                                styles.primary,
                                { backgroundColor: colors.primary },
                                busy && styles.disabled,
                              ]}
                            >
                              <ThemedText style={{ color: colors.onPrimary }}>Salvar</ThemedText>
                            </Pressable>
                            <View style={styles.actions}>
                              {item.status === 'active' ? (
                                <Pressable
                                  onPress={() =>
                                    void run(
                                      async () => {
                                        await pauseRecurringExpense(db, item.id);
                                        setDraft(null);
                                      },
                                      `${recurrenceName(item)} pausada`,
                                    )
                                  }
                                  disabled={busy}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Pausar ${recurrenceName(item)}`}
                                  style={[styles.secondary, { backgroundColor: colors.background }]}
                                >
                                  <ThemedText type="smallBold">⏸ Pausar</ThemedText>
                                </Pressable>
                              ) : (
                                <Pressable
                                  onPress={() =>
                                    void run(
                                      async () => {
                                        await resumeRecurringExpense(
                                          db,
                                          item.id,
                                          monthFromDate(localDateString()),
                                        );
                                        setDraft(null);
                                      },
                                      `${recurrenceName(item)} retomada a partir deste mês`,
                                    )
                                  }
                                  disabled={busy}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Retomar ${recurrenceName(item)}`}
                                  style={[styles.secondary, { backgroundColor: colors.background }]}
                                >
                                  <ThemedText type="smallBold">▶ Retomar</ThemedText>
                                </Pressable>
                              )}
                              <Pressable
                                onPress={() => {
                                  if (confirmEndId !== item.id) {
                                    setConfirmEndId(item.id);
                                    return;
                                  }
                                  void run(
                                    async () => {
                                      await endRecurringExpense(db, item.id);
                                      setDraft(null);
                                    },
                                    `${recurrenceName(item)} encerrada`,
                                    'Os gastos já lançados continuam.',
                                  );
                                }}
                                disabled={busy}
                                accessibilityRole="button"
                                accessibilityLabel={
                                  confirmEndId === item.id
                                    ? `Confirmar encerrar ${recurrenceName(item)}`
                                    : `Encerrar ${recurrenceName(item)}`
                                }
                                style={[styles.secondary, { backgroundColor: colors.background }]}
                              >
                                <ThemedText type="smallBold" style={{ color: colors.danger }}>
                                  {confirmEndId === item.id
                                    ? 'Tocar de novo para encerrar'
                                    : 'Encerrar'}
                                </ThemedText>
                              </Pressable>
                            </View>
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  loader: { flex: 1 },
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  title: { marginTop: Spacing.three },
  hero: { borderRadius: Radius.hero, padding: Spacing.four, gap: Spacing.one },
  heroValue: {
    fontFamily: FontFamily.displayHeavy,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  empty: { borderRadius: Radius.large, padding: Spacing.four, gap: Spacing.two },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8, marginTop: Spacing.two },
  card: { borderRadius: Radius.large, padding: Spacing.three, gap: Spacing.two },
  inactive: { opacity: 0.7 },
  cardRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  iconBubble: {
    width: 40,
    height: 40,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
  cardValue: { alignItems: 'flex-end', gap: 2 },
  editor: { gap: Spacing.two, paddingTop: Spacing.two },
  editorRow: { flexDirection: 'row', gap: Spacing.two },
  editorField: { flex: 1, gap: Spacing.one },
  dayField: { width: 80, gap: Spacing.one },
  input: { fontSize: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  primary: {
    minHeight: 52,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.one,
  },
  actions: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  secondary: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
  },
  danger: {},
  disabled: { opacity: 0.5 },
  error: {},
});
