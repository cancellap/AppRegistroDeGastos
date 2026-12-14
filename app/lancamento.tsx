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
  insertRecurringTransaction,
  insertTransaction,
  type Category,
  type DescriptionSuggestion,
} from '@/../src/db';
import { formatDateForDisplay, localDateString, shiftDateString } from '@/../src/domain/date';
import { monthFromDate } from '@/../src/domain/month';
import { isPositiveCents, parseCents } from '@/../src/domain/money';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLaunchDateStore } from '@/../src/stores/launch-date';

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
    setError('');
    setSaving(true);
    try {
      if (repeatMonthly) {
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
      setMessage(repeatMonthly
        ? `Gasto salvo. Ele se repete todo dia ${Number(date.slice(8, 10))}.`
        : 'Gasto salvo');
      setRepeatMonthly(false);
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

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackButton label="Fechar" />
          <ThemedText type="title" style={styles.heading}>Novo gasto</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.label}>Valor</ThemedText>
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
            onPress={() => { setRepeatMonthly((current) => !current); setMessage(''); }}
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
                  : 'Para assinaturas e contas fixas.'}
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
  save: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.three },
  disabled: { opacity: 0.45 },
  error: { color: '#c62828', marginTop: Spacing.two },
  success: { color: '#18794e', marginTop: Spacing.two },
});
