import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useSQLiteContext } from 'expo-sqlite';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ElementRef,
  type ReactNode,
} from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  Platform,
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
  getDescriptionSuggestions,
  getTransactions,
  getTransactionsForMonth,
  updateTransaction,
  type Category,
  type DescriptionSuggestion,
  type Transaction,
} from '@/../src/db';
import {
  formatDateForDisplay,
  isValidDateString,
  localDateString,
  shiftDateString,
} from '@/../src/domain/date';
import { searchTransactions } from '@/../src/domain/insights';
import { hideToast, showToast } from '@/../src/feedback/toast';
import {
  formatCents,
  formatCentsForInput,
  isPositiveCents,
  parseCents,
} from '@/../src/domain/money';
import { AppIcon } from '@/components/app-icon';
import { useTheme } from '@/hooks/use-theme';
import { Button, IconButton } from '@/components/ui/button';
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
import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { reportError } from '@/../src/feedback/error-log';

type EditState = {
  id: number;
  value: string;
  description: string;
  date: string;
  categoryId: number;
};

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

const SWIPE_THRESHOLD = 64;

function SwipeableExpenseCard({
  item,
  onSwipe,
  children,
}: {
  item: Transaction;
  onSwipe: () => void;
  children: ReactNode;
}) {
  // O cartão acompanha o dedo e revela o fundo "Excluir"; abaixo do limite volta ao lugar.
  const colors = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dx < -28 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderMove: (_event, gesture) => {
          translateX.setValue(Math.min(0, gesture.dx));
        },
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dx < -SWIPE_THRESHOLD) {
            // O item sai da lista na hora; ao desfazer, ele volta montado do zero.
            onSwipe();
            return;
          }
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [onSwipe, translateX],
  );
  return (
    <View
      {...responder.panHandlers}
      style={styles.swipeContainer}
      accessibilityLabel={`Gasto ${item.description || item.categoryName}. Deslize para excluir.`}
    >
      <View
        style={[styles.swipeBackground, { backgroundColor: colors.danger }]}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        <ThemedText style={styles.swipeBackgroundText}>Excluir</ThemedText>
      </View>
      <Animated.View style={{ transform: [{ translateX }] }}>{children}</Animated.View>
    </View>
  );
}

function groupByDate(items: Transaction[]): [string, Transaction[]][] {
  const groups = new Map<string, Transaction[]>();
  for (const item of items) groups.set(item.date, [...(groups.get(item.date) ?? []), item]);
  return [...groups.entries()];
}

export default function ExpensesScreen() {
  const db = useSQLiteContext();
  const { month, categoryId, busca } = useLocalSearchParams<{
    month?: string;
    categoryId?: string;
    busca?: string;
  }>();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [items, setItems] = useState<Transaction[]>([]);
  // Busca: procura em todos os meses, não só no período da tela.
  const [query, setQuery] = useState('');
  const [allItems, setAllItems] = useState<Transaction[] | null>(null);
  const searchRef = useRef<ElementRef<typeof TextInput>>(null);
  const searching = query.trim().length > 0;
  const [filterName, setFilterName] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [suggestions, setSuggestions] = useState<DescriptionSuggestion[]>([]);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);
  const pendingDeleteRef = useRef<Transaction | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteToast = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const focusedRef = useRef(false);

  const load = useCallback(async () => {
    if (!focusedRef.current) return;
    setError('');
    try {
      const [loadedItems, activeCategories] = await Promise.all([
        typeof month === 'string' ? getTransactionsForMonth(db, month) : getTransactions(db),
        getActiveCategories(db),
      ]);
      if (focusedRef.current) {
        const selectedCategoryId = typeof categoryId === 'string' ? Number(categoryId) : null;
        const filtering =
          selectedCategoryId !== null &&
          Number.isSafeInteger(selectedCategoryId) &&
          selectedCategoryId > 0;
        const filtered = filtering
          ? loadedItems.filter((item) => item.categoryId === selectedCategoryId)
          : loadedItems;
        setItems(filtered);
        setFilterName(
          filtering
            ? (filtered[0]?.categoryName ??
                activeCategories.find((category) => category.id === selectedCategoryId)?.name ??
                'categoria')
            : null,
        );
        setCategories(activeCategories);
      }
    } catch (cause) {
      reportError('Gastos: carregar', cause);
      if (focusedRef.current) {
        setError('Não foi possível carregar os gastos. Tente novamente.');
      }
    } finally {
      if (focusedRef.current) setLoading(false);
    }
  }, [db, month, categoryId]);

  const permanentlyDelete = useCallback(
    async (item: Transaction) => {
      try {
        await deleteTransaction(db, item.id);
        setItems((current) => current.filter((entry) => entry.id !== item.id));
        setAllItems((current) => current?.filter((entry) => entry.id !== item.id) ?? null);
        setPendingDelete((current) => (current?.id === item.id ? null : current));
        if (pendingDeleteRef.current?.id === item.id) pendingDeleteRef.current = null;
      } catch (cause) {
        reportError('Gastos: excluir', cause);
        setPendingDelete((current) => (current?.id === item.id ? null : current));
        if (pendingDeleteRef.current?.id === item.id) pendingDeleteRef.current = null;
        showToast({ type: 'error', message: 'Não foi possível excluir o gasto. Tente novamente.' });
      }
    },
    [db],
  );

  const undoDelete = useCallback(() => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    deleteTimer.current = null;
    pendingDeleteRef.current = null;
    setPendingDelete(null);
  }, []);

  const stageDelete = useCallback(
    (item: Transaction) => {
      if (deleteTimer.current) clearTimeout(deleteTimer.current);
      const previous = pendingDeleteRef.current;
      if (previous && previous.id !== item.id) void permanentlyDelete(previous);
      pendingDeleteRef.current = item;
      setPendingDelete(item);
      deleteTimer.current = setTimeout(() => {
        deleteTimer.current = null;
        void permanentlyDelete(item);
      }, 5000);
      deleteToast.current = showToast({
        type: 'info',
        message: 'Gasto excluído',
        duration: 5000,
        action: {
          label: 'Desfazer',
          accessibilityLabel: 'Desfazer exclusão do gasto',
          onPress: undoDelete,
        },
      });
    },
    [permanentlyDelete, undoDelete],
  );

  // Ao sair da tela, a exclusão pendente é confirmada na hora: o "Desfazer"
  // some junto com a tela, então não faz sentido manter um timer solto.
  useEffect(
    () => () => {
      if (deleteTimer.current) clearTimeout(deleteTimer.current);
      deleteTimer.current = null;
      const pending = pendingDeleteRef.current;
      pendingDeleteRef.current = null;
      if (pending) {
        if (deleteToast.current !== null) hideToast(deleteToast.current);
        void deleteTransaction(db, pending.id).catch((cause) =>
          reportError('Gastos: excluir ao sair da tela', cause),
        );
      }
    },
    [db],
  );

  // Keep the delayed delete alive across focus changes; the timer commits the action.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void load();
      return () => {
        focusedRef.current = false;
      };
    }, [load]),
  );

  function startEdit(item: Transaction) {
    setError('');
    setSuggestions([]);
    setSuggestionsOpen(false);
    setShowDatePicker(false);
    setEdit({
      id: item.id,
      value: formatCentsForInput(item.valueCents),
      description: item.description ?? '',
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
      setError('Escolha uma data válida.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateTransaction(db, edit.id, cents, edit.categoryId, edit.date, edit.description);
      setEdit(null);
      setAllItems(null);
      showToast({ message: 'Gasto atualizado' });
      await load();
    } catch (cause) {
      reportError('Gastos: editar', cause);
      showToast({ type: 'error', message: 'Não foi possível editar o gasto. Tente novamente.' });
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    let active = true;
    const query = edit?.description.trim() ?? '';
    if (!query) {
      return () => {
        active = false;
      };
    }
    void getDescriptionSuggestions(db, query)
      .then((matches) => {
        if (active) setSuggestions(matches);
      })
      .catch((cause) => {
        reportError('Gastos: sugestões', cause);
        if (active) setError('Não foi possível carregar as sugestões. Tente novamente.');
      });
    return () => {
      active = false;
    };
  }, [db, edit?.description]);

  useEffect(() => {
    if (!searching || allItems !== null) return;
    let active = true;
    void getTransactions(db)
      .then((all) => {
        if (active) setAllItems(all);
      })
      .catch((cause) => {
        reportError('Gastos: buscar', cause);
        if (active) setError('Não foi possível buscar os gastos. Tente novamente.');
      });
    return () => {
      active = false;
    };
  }, [db, searching, allItems]);

  useEffect(() => {
    if (busca !== '1' || loading) return;
    const timer = setTimeout(() => searchRef.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [busca, loading]);

  const results = searching ? searchTransactions(allItems ?? [], query) : null;
  const visible = results ?? items;

  if (loading) {
    return (
      <ActivityIndicator
        accessibilityLabel="Carregando gastos"
        style={styles.loader}
        color={colors.text}
      />
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={[styles.titleBlock, styles.screenTitle]}>
            <ThemedText type="title">Gastos</ThemedText>
            {typeof month === 'string' ? (
              <ThemedText themeColor="textSecondary">{monthTitle(month)}</ThemedText>
            ) : null}
          </View>
          {filterName ? (
            <View style={[styles.filterChip, { backgroundColor: colors.backgroundElement }]}>
              <ThemedText type="smallBold" style={styles.flexShrink} numberOfLines={1}>
                Categoria: {filterName}
              </ThemedText>
              <Pressable
                onPress={() => router.setParams({ categoryId: undefined } as never)}
                accessibilityRole="button"
                accessibilityLabel="Mostrar todas as categorias"
                style={styles.filterClear}
              >
                <ThemedText type="link" style={{ color: colors.data }}>
                  Ver todas
                </ThemedText>
              </Pressable>
            </View>
          ) : null}
          <View style={[styles.search, { backgroundColor: colors.backgroundElement }]}>
            <AppIcon
              name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
              color={colors.textSecondary}
              size={18}
            />
            <TextInput
              ref={searchRef}
              value={query}
              onChangeText={setQuery}
              placeholder="Buscar por descrição, categoria ou valor"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Buscar gastos em todos os meses"
              returnKeyType="search"
              autoCorrect={false}
              style={[styles.searchInput, { color: colors.text }]}
            />
            {searching ? (
              <Pressable
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel="Limpar busca"
                hitSlop={8}
                style={styles.searchClear}
              >
                <AppIcon
                  name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }}
                  color={colors.textSecondary}
                  size={18}
                />
              </Pressable>
            ) : null}
          </View>
          {results ? (
            <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
              {allItems === null
                ? 'Buscando…'
                : results.length === 0
                  ? 'Nada encontrado em nenhum mês.'
                  : `${results.length === 1 ? '1 gasto' : `${results.length} gastos`} em todos os meses · ${formatCents(results.reduce((sum, item) => sum + item.valueCents, 0))}`}
            </ThemedText>
          ) : null}
          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : null}
          {results ? null : items.length === 0 && !pendingDelete ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {filterName
                ? 'Nenhum gasto desta categoria no período.'
                : typeof month === 'string'
                  ? 'Nenhum gasto neste mês.'
                  : 'Nenhum gasto lançado ainda.'}
            </ThemedText>
          ) : null}
          {results === null && items.length === 0 && !pendingDelete
            ? null
            : groupByDate(visible.filter((item) => item.id !== pendingDelete?.id)).map(
                ([date, dayItems]) => (
                  <View key={date} style={styles.group}>
                    <ThemedText
                      type="smallBold"
                      themeColor="textSecondary"
                      style={styles.dateHeading}
                    >
                      {formatDateForDisplay(date)}
                    </ThemedText>
                    {dayItems.map((item) => (
                      <SwipeableExpenseCard
                        key={item.id}
                        item={item}
                        onSwipe={() => stageDelete(item)}
                      >
                        <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                          {edit?.id === item.id ? (
                            <>
                              <MoneyInput
                                value={edit.value}
                                onChangeText={(value) => setEdit({ ...edit, value })}
                                accessibilityLabel="Valor do gasto em edição"
                                style={[
                                  fieldStyles.input,
                                  styles.input,
                                  { color: colors.text, backgroundColor: colors.background },
                                ]}
                              />
                              <View style={styles.dateOptions}>
                                {[
                                  { label: 'Hoje', value: localDateString() },
                                  { label: 'Ontem', value: shiftDateString(localDateString(), -1) },
                                ].map((option) => (
                                  <Pressable
                                    key={option.label}
                                    onPress={() => setEdit({ ...edit, date: option.value })}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Data do gasto em edição: ${option.label}`}
                                    accessibilityState={{ selected: edit.date === option.value }}
                                    style={[
                                      styles.dateChoice,
                                      {
                                        backgroundColor:
                                          edit.date === option.value
                                            ? colors.accent
                                            : colors.background,
                                      },
                                    ]}
                                  >
                                    <ThemedText
                                      type="smallBold"
                                      style={
                                        edit.date === option.value
                                          ? { color: colors.onAccent }
                                          : undefined
                                      }
                                    >
                                      {option.label}
                                    </ThemedText>
                                  </Pressable>
                                ))}
                                <Pressable
                                  onPress={() => setShowDatePicker(true)}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Data do gasto em edição, ${isValidDateString(edit.date) ? formatDateForDisplay(edit.date) : edit.date}`}
                                  style={[
                                    styles.dateChoice,
                                    { backgroundColor: colors.background },
                                  ]}
                                >
                                  <View style={styles.calendarChoice}>
                                    <AppIcon
                                      name={{
                                        ios: 'calendar',
                                        android: 'calendar_today',
                                        web: 'calendar_today',
                                      }}
                                      color={colors.textSecondary}
                                      size={16}
                                    />
                                    <ThemedText type="smallBold">
                                      {isValidDateString(edit.date)
                                        ? formatDateForDisplay(edit.date)
                                        : edit.date}
                                    </ThemedText>
                                  </View>
                                </Pressable>
                              </View>
                              {showDatePicker ? (
                                <DateTimePicker
                                  value={new Date(`${edit.date}T12:00:00`)}
                                  mode="date"
                                  onValueChange={(_event, selectedDate) => {
                                    if (selectedDate)
                                      setEdit({ ...edit, date: localDateString(selectedDate) });
                                    setShowDatePicker(false);
                                  }}
                                  onDismiss={() => setShowDatePicker(false)}
                                />
                              ) : null}
                              <TextInput
                                value={edit.description}
                                onChangeText={(description) => {
                                  setEdit({ ...edit, description });
                                  setSuggestions([]);
                                  setSuggestionsOpen(true);
                                }}
                                placeholder="Descrição (opcional)"
                                placeholderTextColor={colors.textSecondary}
                                accessibilityLabel="Descrição do gasto em edição"
                                style={[
                                  fieldStyles.input,
                                  styles.input,
                                  { color: colors.text, backgroundColor: colors.background },
                                ]}
                              />
                              {suggestionsOpen && suggestions.length > 0 ? (
                                <View style={styles.suggestions}>
                                  {suggestions.map((suggestion) => (
                                    <Pressable
                                      key={suggestion.description}
                                      onPress={() => {
                                        setEdit({
                                          ...edit,
                                          description: suggestion.description,
                                          categoryId: categories.some(
                                            (category) => category.id === suggestion.categoryId,
                                          )
                                            ? suggestion.categoryId
                                            : edit.categoryId,
                                        });
                                        setSuggestionsOpen(false);
                                      }}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Usar descrição ${suggestion.description}, categoria ${suggestion.categoryName}`}
                                      style={[
                                        styles.suggestion,
                                        { backgroundColor: colors.background },
                                      ]}
                                    >
                                      <ThemedText>{suggestion.description}</ThemedText>
                                      <ThemedText themeColor="textSecondary">
                                        {suggestion.categoryName}
                                      </ThemedText>
                                    </Pressable>
                                  ))}
                                </View>
                              ) : null}
                              <View style={styles.categoryList}>
                                {[
                                  ...categories,
                                  ...(categories.some((category) => category.id === item.categoryId)
                                    ? []
                                    : [
                                        {
                                          id: item.categoryId,
                                          name: `${item.categoryName} (arquivada)`,
                                          icon: 'tag',
                                          color: '#6B7280',
                                        },
                                      ]),
                                ].map((category) => (
                                  <Pressable
                                    key={category.id}
                                    onPress={() => setEdit({ ...edit, categoryId: category.id })}
                                    accessibilityRole="radio"
                                    accessibilityState={{
                                      selected: category.id === edit.categoryId,
                                    }}
                                    accessibilityLabel={`Categoria ${category.name}`}
                                    style={[
                                      styles.category,
                                      {
                                        backgroundColor:
                                          category.id === edit.categoryId
                                            ? colors.accent
                                            : colors.background,
                                      },
                                    ]}
                                  >
                                    <ThemedText
                                      type="small"
                                      style={
                                        category.id === edit.categoryId
                                          ? { color: colors.onAccent }
                                          : undefined
                                      }
                                    >
                                      {category.name}
                                    </ThemedText>
                                  </Pressable>
                                ))}
                              </View>
                              <View style={styles.actions}>
                                <Button
                                  variant="ghost"
                                  label="Cancelar"
                                  onPress={() => setEdit(null)}
                                  accessibilityLabel="Cancelar edição"
                                />
                                <Button
                                  variant="primary"
                                  label={saving ? 'Salvando…' : 'Salvar'}
                                  onPress={() => void saveEdit()}
                                  disabled={saving}
                                  accessibilityLabel="Salvar edição"
                                />
                              </View>
                            </>
                          ) : (
                            <View style={styles.row}>
                              <View style={styles.details}>
                                <ThemedText type="subtitle" style={styles.amount}>
                                  {formatCents(item.valueCents)}
                                </ThemedText>
                                <ThemedText
                                  type="small"
                                  themeColor="textSecondary"
                                  numberOfLines={1}
                                >
                                  {item.description ||
                                    `${item.categoryName}${item.categoryArchived ? ' (arquivada)' : ''}`}
                                </ThemedText>
                                {item.recurrenceId || item.installmentId ? (
                                  <View style={styles.tags}>
                                    {item.recurrenceId ? (
                                      <View
                                        style={[styles.tag, { backgroundColor: colors.dataSoft }]}
                                      >
                                        <ThemedText type="caption" style={{ color: colors.data }}>
                                          ↻ Mensalidade
                                        </ThemedText>
                                      </View>
                                    ) : null}
                                    {item.installmentId ? (
                                      <View
                                        style={[styles.tag, { backgroundColor: colors.dataSoft }]}
                                      >
                                        <ThemedText type="caption" style={{ color: colors.data }}>
                                          ÷ Parcela
                                        </ThemedText>
                                      </View>
                                    ) : null}
                                  </View>
                                ) : null}
                              </View>
                              <IconButton
                                icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                                color={colors.textSecondary}
                                style={{ backgroundColor: colors.background }}
                                onPress={() => startEdit(item)}
                                accessibilityLabel={`Editar gasto de ${formatCents(item.valueCents)}`}
                              />
                              <IconButton
                                icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
                                color={colors.danger}
                                style={{ backgroundColor: colors.dangerSoft }}
                                onPress={() => stageDelete(item)}
                                accessibilityLabel={`Excluir gasto de ${formatCents(item.valueCents)}`}
                              />
                            </View>
                          )}
                        </View>
                      </SwipeableExpenseCard>
                    ))}
                  </View>
                ),
              )}
        </ScrollView>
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
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  loader: { flex: 1 },
  empty: { marginTop: Spacing.four },
  screenTitle: { marginTop: Spacing.two },
  titleBlock: { gap: Spacing.half },
  flexShrink: { flexShrink: 1 },
  search: {
    minHeight: 48,
    borderRadius: Radius.pill,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  searchInput: {
    flex: 1,
    minHeight: 48,
    fontFamily: FontFamily.body,
    fontSize: 16,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
  },
  searchClear: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  filterChip: {
    minHeight: 52,
    borderRadius: Radius.medium,
    paddingLeft: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  filterClear: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
  dateHeading: { marginTop: Spacing.two, marginLeft: Spacing.one },
  dateOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  dateChoice: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarChoice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  swipeContainer: { borderRadius: Radius.large, overflow: 'hidden' },
  swipeBackground: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radius.large,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: Spacing.four,
  },
  swipeBackgroundText: { color: '#FFFFFF', fontFamily: FontFamily.bodyBold },
  group: { gap: Spacing.two },
  card: { borderRadius: Radius.large, padding: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  details: { flex: 1, minWidth: 0, gap: Spacing.half },
  amount: { fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', gap: Spacing.one, marginTop: Spacing.one },
  tag: { borderRadius: Radius.pill, paddingHorizontal: Spacing.two, paddingVertical: 2 },
  input: { marginBottom: Spacing.two },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  suggestions: { gap: Spacing.one, marginBottom: Spacing.two },
  suggestion: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  category: {
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
});
