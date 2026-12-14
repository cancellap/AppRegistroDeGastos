import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import {
  AppState,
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
  getDescriptionSuggestions,
  applyRecurringExpenses,
  getLastCategoryId,
  insertInstallmentPurchase,
  insertRecurringTransaction,
  insertTransaction,
  type Category,
  type DescriptionSuggestion,
} from '@/../src/db';
import { formatDateForDisplay, localDateString, shiftDateString } from '@/../src/domain/date';
import {
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  installmentPreview,
} from '@/../src/domain/installments';
import { monthFromDate } from '@/../src/domain/month';
import { formatCents, isPositiveCents, parseCents } from '@/../src/domain/money';
import { nextMonth } from '@/../src/domain/recurrence';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLaunchDateStore } from '@/../src/stores/launch-date';

const QUICK_COUNTS = [2, 3, 6, 10, 12];

/** "2027-03" → "03/2027". */
function monthLabel(month: string): string {
  return `${month.slice(5, 7)}/${month.slice(0, 4)}`;
}

function addMonths(month: string, count: number): string {
  let result = month;
  for (let index = 0; index < count; index += 1) result = nextMonth(result);
  return result;
}

function QuickExpenseForm() {
  const db = useSQLiteContext();
  const inputRef = useRef<ElementRef<typeof TextInput>>(null);
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [value, setValue] = useState('');
  const date = useLaunchDateStore((state) => state.date);
  const today = useLaunchDateStore((state) => state.observedToday);
  const setDate = useLaunchDateStore((state) => state.setDate);
  const refreshToday = useLaunchDateStore((state) => state.refreshToday);
  const [description, setDescription] = useState('');
  const [suggestions, setSuggestions] = useState<DescriptionSuggestion[]>([]);
  // Só mostra sugestões enquanto o usuário digita; escolher uma ou salvar fecha a lista.
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [repeatMonthly, setRepeatMonthly] = useState(false);
  // "Parcelar" e "Repetir todo mês" são exclusivos: ligar um desliga o outro.
  const [installmentsOn, setInstallmentsOn] = useState(false);
  const [installmentCount, setInstallmentCount] = useState(2);
  const [firstNumber, setFirstNumber] = useState(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshToday();
    });
    return () => subscription.remove();
  }, [refreshToday]);

  useFocusEffect(useCallback(() => {
    refreshToday();
    let mounted = true;
    async function load() {
      try {
        const active = await getActiveCategories(db);
        const last = await getLastCategoryId(db);
        if (mounted) {
          setCategories(active);
          setCategoryId((current) => active.some((item) => item.id === current)
            ? current
            : active.some((item) => item.id === last) ? last : active[0]?.id ?? null);
        }
      } catch {
        if (mounted) setError('Não foi possível carregar as categorias. Tente novamente.');
      } finally {
        if (mounted) {
          setLoading(false);
          setTimeout(() => inputRef.current?.focus(), 100);
        }
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [db, refreshToday]));

  useEffect(() => {
    let active = true;
    const query = description.trim();
    if (!query) {
      return () => { active = false; };
    }
    void getDescriptionSuggestions(db, query)
      .then((matches) => { if (active) setSuggestions(matches); })
      .catch(() => {
        if (active) setError('Não foi possível carregar as sugestões. Tente novamente.');
      });
    return () => { active = false; };
  }, [db, description]);

  async function save() {
    const cents = parseCents(value);
    if (!isPositiveCents(cents)) {
      setError('Digite um valor válido, como 12,34.');
      inputRef.current?.focus();
      return;
    }
    if (categoryId === null) {
      setError('Crie uma categoria antes de salvar o gasto.');
      return;
    }
    if (installmentsOn && cents < installmentCount) {
      setError('O total é pequeno demais para tantas parcelas.');
      inputRef.current?.focus();
      return;
    }
    setError('');
    setSaving(true);
    try {
      if (installmentsOn) {
        await insertInstallmentPurchase(db, {
          totalCents: cents,
          installments: installmentCount,
          firstNumber,
          categoryId,
          date,
          description,
        });
      } else if (repeatMonthly) {
        await insertRecurringTransaction(db, cents, categoryId, date, description);
        // Gasto retroativo de outro mês: lança também os meses seguintes até hoje.
        await applyRecurringExpenses(db, monthFromDate(today));
      } else {
        await insertTransaction(db, cents, categoryId, date, description);
      }
      setValue('');
      setDescription('');
      setSuggestions([]);
      setSuggestionsOpen(false);
      const remaining = installmentCount - firstNumber + 1;
      setMessage(installmentsOn
        ? `Parcelamento salvo: ${remaining === 1 ? '1 parcela' : `${remaining} parcelas`}, até ${monthLabel(addMonths(monthFromDate(date), remaining - 1))}.`
        : repeatMonthly
          ? `Gasto salvo. Ele se repete todo dia ${Number(date.slice(8, 10))}.`
          : 'Gasto salvo');
      setRepeatMonthly(false);
      setInstallmentsOn(false);
      setInstallmentCount(2);
      setFirstNumber(1);
      inputRef.current?.focus();
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Carregando" color={colors.text} />;
  }

  const yesterday = shiftDateString(today, -1);
  const customDate = date !== today && date !== yesterday;
  const typedCents = parseCents(value);
  const remainingInstallments = installmentCount - firstNumber + 1;
  const preview = installmentsOn && isPositiveCents(typedCents) && typedCents >= installmentCount
    ? installmentPreview(typedCents, installmentCount, firstNumber, formatCents)
    : null;

  function changeCount(next: number) {
    const count = Math.min(MAX_INSTALLMENTS, Math.max(MIN_INSTALLMENTS, next));
    setInstallmentCount(count);
    setFirstNumber((current) => Math.min(current, count));
    setMessage('');
  }

  function toggleInstallments() {
    const turningOn = !installmentsOn;
    setInstallmentsOn(turningOn);
    setRepeatMonthly(false);
    setMessage('');
    // Como na planilha: parcelas vão para a categoria "Parcelas", se existir.
    const parcelas = categories.find((category) => category.name.trim().toLowerCase() === 'parcelas');
    if (turningOn && parcelas) setCategoryId(parcelas.id);
  }

  function toggleRepeat() {
    setRepeatMonthly((current) => !current);
    setInstallmentsOn(false);
    setMessage('');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackButton label="Fechar" />
          <ThemedText type="title" style={styles.heading}>Novo gasto</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.label}>
            {installmentsOn ? 'Valor total da compra' : 'Valor'}
          </ThemedText>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={(text) => { setValue(text); setMessage(''); setError(''); }}
            keyboardType="decimal-pad"
            placeholder="R$ 0,00"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Valor do gasto"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
            style={[styles.valueInput, { color: colors.text, borderColor: colors.textSecondary }]}
          />

          <ThemedText themeColor="textSecondary" style={styles.label}>Descrição (opcional)</ThemedText>
          <TextInput
            value={description}
            onChangeText={(text) => {
              setDescription(text);
              setSuggestions([]);
              setSuggestionsOpen(true);
              setMessage('');
              setError('');
            }}
            placeholder="Ex.: mercado"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Descrição do gasto"
            returnKeyType="next"
            style={[styles.descriptionInput, { color: colors.text, borderColor: colors.textSecondary }]}
          />
          {suggestionsOpen && suggestions.length > 0 ? (
            <View style={styles.suggestions}>
              {suggestions.map((suggestion) => (
                <Pressable
                  key={suggestion.description}
                  onPress={() => {
                    setDescription(suggestion.description);
                    if (categories.some((category) => category.id === suggestion.categoryId)) {
                      setCategoryId(suggestion.categoryId);
                    }
                    setSuggestions([]);
                    setSuggestionsOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Usar descrição ${suggestion.description}, categoria ${suggestion.categoryName}`}
                  style={[styles.suggestion, { backgroundColor: colors.backgroundElement }]}
                >
                  <ThemedText>{suggestion.description}</ThemedText>
                  <ThemedText themeColor="textSecondary">{suggestion.categoryName}</ThemedText>
                </Pressable>
              ))}
            </View>
          ) : null}

          <ThemedText themeColor="textSecondary" style={styles.label}>Categoria</ThemedText>
          {categories.length === 0 ? (
            <ThemedText themeColor="textSecondary">Nenhuma categoria cadastrada. Crie uma categoria para começar.</ThemedText>
          ) : (
            <View style={styles.categoryList}>
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => setCategoryId(category.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Categoria ${category.name}`}
                    style={[
                      styles.category,
                      { backgroundColor: selected ? colors.backgroundSelected : colors.backgroundElement },
                    ]}
                  >
                    <CategoryIcon icon={category.icon} color={category.color} />
                    <ThemedText>
                      {category.name}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          )}

          <ThemedText themeColor="textSecondary" style={styles.label}>Data</ThemedText>
          <View style={styles.dateOptions}>
            <Pressable
              onPress={() => setDate(today)}
              accessibilityRole="button"
              accessibilityLabel="Usar Hoje"
              accessibilityState={{ selected: date === today }}
              style={[styles.dateChoice, { backgroundColor: date === today ? colors.backgroundSelected : colors.backgroundElement }]}
            >
              <ThemedText>Hoje</ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setDate(yesterday)}
              accessibilityRole="button"
              accessibilityLabel="Usar Ontem"
              accessibilityState={{ selected: date === yesterday }}
              style={[styles.dateChoice, { backgroundColor: date === yesterday ? colors.backgroundSelected : colors.backgroundElement }]}
            >
              <ThemedText>Ontem</ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setShowDatePicker(true)}
              accessibilityRole="button"
              accessibilityLabel={`Abrir calendário. Data ${formatDateForDisplay(date)}`}
              accessibilityState={{ selected: customDate }}
              style={[styles.dateChoice, { backgroundColor: customDate ? colors.backgroundSelected : colors.backgroundElement }]}
            >
              <ThemedText>{customDate ? `📅 ${formatDateForDisplay(date).slice(0, 5)}` : '📅'}</ThemedText>
            </Pressable>
          </View>
          <ThemedText
            themeColor={date === today ? 'textSecondary' : undefined}
            style={date !== today ? [styles.selectedDate, { color: colors.text }] : undefined}
          >
            {formatDateForDisplay(date)}{date !== today ? ' · Data diferente de hoje' : ''}
          </ThemedText>
          {showDatePicker ? (
            <DateTimePicker
              value={new Date(`${date}T12:00:00`)}
              mode="date"
              onValueChange={(_event, selectedDate) => {
                setDate(localDateString(selectedDate));
                setShowDatePicker(false);
              }}
              onDismiss={() => setShowDatePicker(false)}
            />
          ) : null}

          <Pressable
            onPress={toggleRepeat}
            accessibilityRole="switch"
            accessibilityLabel="Repetir todo mês"
            accessibilityState={{ checked: repeatMonthly }}
            style={[
              styles.repeatRow,
              { backgroundColor: repeatMonthly ? colors.backgroundSelected : colors.backgroundElement },
            ]}
          >
            <View style={styles.repeatText}>
              <ThemedText type="smallBold">↻ Repetir todo mês</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {repeatMonthly
                  ? `Lança sozinho todo dia ${Number(date.slice(8, 10))}${Number(date.slice(8, 10)) > 28 ? ' (ou no último dia do mês)' : ''}.`
                  : installmentsOn ? 'Desliga o parcelamento.' : 'Para assinaturas e contas fixas.'}
              </ThemedText>
            </View>
            <View
              style={[
                styles.toggleTrack,
                { backgroundColor: repeatMonthly ? colors.text : colors.textSecondary },
              ]}
            >
              <View
                style={[
                  styles.toggleThumb,
                  { backgroundColor: colors.background },
                  repeatMonthly && styles.toggleThumbOn,
                ]}
              />
            </View>
          </Pressable>

          <View
            style={[
              styles.installmentBox,
              { backgroundColor: installmentsOn ? colors.backgroundSelected : colors.backgroundElement },
            ]}
          >
            <Pressable
              onPress={toggleInstallments}
              accessibilityRole="switch"
              accessibilityLabel="Parcelar"
              accessibilityState={{ checked: installmentsOn }}
              style={styles.installmentHeader}
            >
              <View style={styles.repeatText}>
                <ThemedText type="smallBold">÷ Parcelar</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {installmentsOn
                    ? 'Uma parcela por mês, a partir da data escolhida.'
                    : repeatMonthly ? 'Desliga o “Repetir todo mês”.' : 'Para compras no cartão em várias vezes.'}
                </ThemedText>
              </View>
              <View
                style={[
                  styles.toggleTrack,
                  { backgroundColor: installmentsOn ? colors.text : colors.textSecondary },
                ]}
              >
                <View
                  style={[
                    styles.toggleThumb,
                    { backgroundColor: colors.background },
                    installmentsOn && styles.toggleThumbOn,
                  ]}
                />
              </View>
            </Pressable>

            {installmentsOn ? (
              <View style={styles.installmentBody}>
                <View style={styles.stepperRow}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.stepperLabel}>Parcelas</ThemedText>
                  <Pressable
                    onPress={() => changeCount(installmentCount - 1)}
                    disabled={installmentCount <= MIN_INSTALLMENTS}
                    accessibilityRole="button"
                    accessibilityLabel="Menos parcelas"
                    style={[styles.stepperButton, { backgroundColor: colors.background }, installmentCount <= MIN_INSTALLMENTS && styles.disabled]}
                  >
                    <ThemedText type="smallBold">−</ThemedText>
                  </Pressable>
                  <ThemedText
                    type="smallBold"
                    style={styles.stepperValue}
                    accessibilityLabel={`${installmentCount} parcelas`}
                  >
                    {installmentCount}x
                  </ThemedText>
                  <Pressable
                    onPress={() => changeCount(installmentCount + 1)}
                    disabled={installmentCount >= MAX_INSTALLMENTS}
                    accessibilityRole="button"
                    accessibilityLabel="Mais parcelas"
                    style={[styles.stepperButton, { backgroundColor: colors.background }, installmentCount >= MAX_INSTALLMENTS && styles.disabled]}
                  >
                    <ThemedText type="smallBold">+</ThemedText>
                  </Pressable>
                </View>
                <View style={styles.quickCounts}>
                  {QUICK_COUNTS.map((count) => {
                    const selected = count === installmentCount;
                    return (
                      <Pressable
                        key={count}
                        onPress={() => changeCount(count)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Parcelar em ${count}x`}
                        style={[styles.quickCount, { backgroundColor: selected ? colors.text : colors.background }]}
                      >
                        <ThemedText type="small" style={selected ? { color: colors.background } : undefined}>{count}x</ThemedText>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.stepperRow}>
                  <View style={styles.stepperLabel}>
                    <ThemedText type="small" themeColor="textSecondary">Começa na parcela</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>Já em andamento? Avance aqui.</ThemedText>
                  </View>
                  <Pressable
                    onPress={() => { setFirstNumber((current) => Math.max(1, current - 1)); setMessage(''); }}
                    disabled={firstNumber <= 1}
                    accessibilityRole="button"
                    accessibilityLabel="Parcela inicial anterior"
                    style={[styles.stepperButton, { backgroundColor: colors.background }, firstNumber <= 1 && styles.disabled]}
                  >
                    <ThemedText type="smallBold">−</ThemedText>
                  </Pressable>
                  <ThemedText
                    type="smallBold"
                    style={styles.stepperValue}
                    accessibilityLabel={`Começa na parcela ${firstNumber} de ${installmentCount}`}
                  >
                    {firstNumber}/{installmentCount}
                  </ThemedText>
                  <Pressable
                    onPress={() => { setFirstNumber((current) => Math.min(installmentCount, current + 1)); setMessage(''); }}
                    disabled={firstNumber >= installmentCount}
                    accessibilityRole="button"
                    accessibilityLabel="Próxima parcela inicial"
                    style={[styles.stepperButton, { backgroundColor: colors.background }, firstNumber >= installmentCount && styles.disabled]}
                  >
                    <ThemedText type="smallBold">+</ThemedText>
                  </Pressable>
                </View>

                <View style={[styles.preview, { backgroundColor: colors.background }]} accessibilityLiveRegion="polite">
                  {preview ? (
                    <>
                      <ThemedText type="smallBold">{preview}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {remainingInstallments === 1 ? '1 lançamento' : `${remainingInstallments} lançamentos`}
                        {' · de '}{monthLabel(monthFromDate(date))}
                        {remainingInstallments > 1 ? ` a ${monthLabel(addMonths(monthFromDate(date), remainingInstallments - 1))}` : ''}
                      </ThemedText>
                    </>
                  ) : (
                    <ThemedText type="small" themeColor="textSecondary">
                      Digite o valor total para ver as parcelas.
                    </ThemedText>
                  )}
                </View>
              </View>
            ) : null}
          </View>

          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {message ? (
            <ThemedText accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.success}>
              {message}
            </ThemedText>
          ) : null}
          <Pressable
            onPress={() => void save()}
            disabled={saving || categories.length === 0}
            accessibilityRole="button"
            accessibilityLabel="Salvar gasto"
            style={[styles.save, { backgroundColor: colors.text }, (saving || categories.length === 0) && styles.disabled]}
          >
            <ThemedText style={{ color: colors.background }}>{saving ? 'Salvando…' : 'Salvar'}</ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

export default function QuickExpenseScreen() {
  return <QuickExpenseForm />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two, paddingBottom: 48 },
  heading: { marginBottom: Spacing.two },
  label: { marginTop: Spacing.two },
  valueInput: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, fontSize: 32, minHeight: 64 },
  descriptionInput: { minHeight: 48, borderWidth: 1, borderRadius: 12, padding: Spacing.three },
  suggestions: { gap: Spacing.one },
  suggestion: { minHeight: 48, paddingHorizontal: Spacing.three, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  category: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, justifyContent: 'center', borderRadius: 22 },
  dateOptions: { flexDirection: 'row', gap: Spacing.two },
  dateChoice: { minHeight: 48, minWidth: 64, paddingHorizontal: Spacing.three, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  selectedDate: { fontWeight: '700' },
  repeatRow: { minHeight: 56, borderRadius: 12, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginTop: Spacing.two },
  repeatText: { flex: 1, gap: 2 },
  toggleTrack: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  toggleThumb: { width: 20, height: 20, borderRadius: 10 },
  toggleThumbOn: { alignSelf: 'flex-end' },
  installmentBox: { borderRadius: 12, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: Spacing.two },
  installmentHeader: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  installmentBody: { gap: Spacing.three, paddingBottom: Spacing.two },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepperLabel: { flex: 1 },
  hint: { fontSize: 12, lineHeight: 16 },
  stepperButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  stepperValue: { minWidth: 52, textAlign: 'center', fontSize: 18 },
  quickCounts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  quickCount: { minHeight: 36, minWidth: 48, paddingHorizontal: Spacing.three, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  preview: { borderRadius: 10, padding: Spacing.three, gap: 2 },
  save: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.three },
  disabled: { opacity: 0.45 },
  error: { color: '#c62828', marginTop: Spacing.two },
  success: { color: '#18794e', marginTop: Spacing.two },
});
