import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { BackButton } from '@/components/back-button';
import { ExpenseEditor, type ExpenseDraft } from '@/components/expenses/expense-editor';
import { ExpenseSummary } from '@/components/expenses/expense-summary';
import { SwipeableExpenseCard } from '@/components/expenses/swipeable-expense-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontFamily, MaxContentWidth, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import {
  deleteTransaction,
  getActiveCategories,
  getTransactions,
  getTransactionsForMonth,
  updateTransaction,
  type Category,
  type Transaction,
} from '@/db';
import { formatDateForDisplay, isValidDateString } from '@/domain/date';
import { searchTransactions } from '@/domain/insights';
import { formatCents, isPositiveCents, parseCents } from '@/domain/money';
import { monthLongTitle } from '@/domain/month';
import { reportError } from '@/feedback/error-log';
import { hideToast, showToast } from '@/feedback/toast';
import { useTheme } from '@/hooks/use-theme';

type DaySection = { title: string; data: Transaction[] };

/** Agrupa por dia, mantendo a ordem (mais recente primeiro). */
function groupByDate(items: Transaction[]): DaySection[] {
  const groups = new Map<string, Transaction[]>();
  for (const item of items) groups.set(item.date, [...(groups.get(item.date) ?? []), item]);
  return [...groups.entries()].map(([title, data]) => ({ title, data }));
}

export default function ExpensesScreen() {
  const db = useSQLiteContext();
  const { month, categoryId, busca } = useLocalSearchParams<{
    month?: string;
    categoryId?: string;
    busca?: string;
  }>();
  const router = useRouter();
  const colors = useTheme();
  const [items, setItems] = useState<Transaction[]>([]);
  // Busca: procura em todos os meses, não só no período da tela.
  const [query, setQuery] = useState('');
  const [allItems, setAllItems] = useState<Transaction[] | null>(null);
  const searchRef = useRef<ElementRef<typeof TextInput>>(null);
  const searching = query.trim().length > 0;
  const [filterName, setFilterName] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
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
    setEditingId(item.id);
  }

  async function saveEdit(draft: ExpenseDraft) {
    const cents = parseCents(draft.value);
    if (!isPositiveCents(cents)) {
      setError('Digite um valor válido, como 12,34.');
      return;
    }
    if (!isValidDateString(draft.date)) {
      setError('Escolha uma data válida.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateTransaction(db, draft.id, cents, draft.categoryId, draft.date, draft.description);
      setEditingId(null);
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
  const hideList = results === null && items.length === 0 && !pendingDelete;
  const sections = hideList
    ? []
    : groupByDate(visible.filter((item) => item.id !== pendingDelete?.id));

  if (loading) {
    return (
      <ActivityIndicator
        accessibilityLabel="Carregando gastos"
        style={styles.loader}
        color={colors.text}
      />
    );
  }

  const listHeader = (
    <View style={styles.header}>
      <BackButton />
      <View style={[styles.titleBlock, styles.screenTitle]}>
        <ThemedText type="title">Gastos</ThemedText>
        {typeof month === 'string' ? (
          <ThemedText themeColor="textSecondary">{monthLongTitle(month)}</ThemedText>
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
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {/* Lista virtualizada: com anos de planilha importados, só desenha o que aparece. */}
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={listHeader}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          renderSectionHeader={({ section }) => (
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.dateHeading}>
              {formatDateForDisplay(section.title)}
            </ThemedText>
          )}
          renderItem={({ item }) => (
            <View style={styles.item}>
              <SwipeableExpenseCard item={item} onSwipe={() => stageDelete(item)}>
                <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
                  {editingId === item.id ? (
                    <ExpenseEditor
                      item={item}
                      categories={categories}
                      saving={saving}
                      onCancel={() => setEditingId(null)}
                      onSave={(draft) => void saveEdit(draft)}
                      onError={setError}
                    />
                  ) : (
                    <ExpenseSummary
                      item={item}
                      onEdit={() => startEdit(item)}
                      onDelete={() => stageDelete(item)}
                    />
                  )}
                </View>
              </SwipeableExpenseCard>
            </View>
          )}
        />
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
  header: { gap: Spacing.three },
  // Mesmos espaços de antes: 24 acima de cada dia, 8 entre os gastos.
  dateHeading: { marginTop: Spacing.three + Spacing.two, marginLeft: Spacing.one },
  item: { marginTop: Spacing.two },
  card: { borderRadius: Radius.large, padding: Spacing.three },
});
