import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  applyRecurringExpenses,
  getCategories,
  getMonth,
  getMonthlyReport,
  getOrCreateMonth,
  getSavingsCategoryIds,
  getTransactionsForMonth,
  type MonthlyPlan,
  type Transaction,
} from "@/../src/db";
import { formatDateForDisplay, localDateString } from "@/../src/domain/date";
import { formatCents } from "@/../src/domain/money";
import {
  calculateMonthSummary,
  monthFromDate,
  type MonthCategorySummaryInput,
  type MonthSummary,
} from "@/../src/domain/month";
import { CategoryIcon } from "@/components/category-icon";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Colors, Spacing } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  return `${MONTH_NAMES[Number(monthNumber) - 1]} de ${year}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function categoryStatus(
  savings: boolean | undefined,
  differenceCents: number,
): { text: string; over: boolean } {
  const amount = formatCents(Math.abs(differenceCents));
  if (savings) {
    if (differenceCents > 0) return { text: `faltam guardar ${amount}`, over: false };
    if (differenceCents === 0) return { text: "meta atingida ✓", over: false };
    return { text: `guardou ${amount} a mais`, over: false };
  }
  return differenceCents < 0
    ? { text: `passou ${amount}`, over: true }
    : { text: `sobram ${amount}`, over: false };
}

function shiftMonth(month: string, offset: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + offset, 1, 12);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export default function MonthScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === "dark" ? "dark" : "light"];
  const [month, setMonth] = useState(() => localDateString().slice(0, 7));
  const [plan, setPlan] = useState<MonthlyPlan | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [inherited, setInherited] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(month.slice(0, 4)));
  const reduceMotion = useReducedMotion();
  const [monthOpacity] = useState(() => new Animated.Value(0));
  const [monthOffset] = useState(() => new Animated.Value(16));
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const loadSequence = useRef(0);

  useEffect(() => {
    if (!loadedMonth) return;
    if (reduceMotion !== false) {
      monthOpacity.setValue(1);
      monthOffset.setValue(0);
      return;
    }

    Animated.parallel([
      Animated.timing(monthOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: Platform.OS !== "web",
      }),
      Animated.timing(monthOffset, {
        toValue: 0,
        duration: 300,
        useNativeDriver: Platform.OS !== "web",
      }),
    ]).start();
  }, [loadedMonth, monthOffset, monthOpacity, reduceMotion]);

  function changeMonth(nextMonth: string) {
    if (nextMonth === month) return;
    if (reduceMotion === false) {
      monthOpacity.setValue(0);
      monthOffset.setValue(nextMonth > month ? 10 : -10);
    }
    setMonth(nextMonth);
  }

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError("");
    setCopied(false);
    try {
      try {
        // Mensalidades: lança o que faltar até o mês atual, sem duplicar.
        await applyRecurringExpenses(db, monthFromDate(localDateString()));
      } catch {
        // Uma falha aqui não impede de ver o mês; tenta de novo no próximo foco.
      }
      const existing = await getMonth(db, month);
      const loadedPlan = existing ?? (await getOrCreateMonth(db, month));
      const [loadedTransactions, loadedReport, loadedCategories, savingsIds] =
        await Promise.all([
          getTransactionsForMonth(db, month),
          getMonthlyReport(db, month),
          getCategories(db),
          getSavingsCategoryIds(db),
        ]);
      if (sequence !== loadSequence.current) return;
      const plannedByCategory = new Map(
        loadedPlan.budgets.map((budget) => [
          budget.categoryId,
          budget.plannedCents,
        ]),
      );
      const spentByCategory = new Map(
        loadedReport.categories.map((category) => [
          category.categoryId,
          category.totalCents,
        ]),
      );
      const categoryInputs: MonthCategorySummaryInput[] = loadedCategories
        .filter((category) => {
          if (!category.archivedAt) return true;
          const plannedCents = plannedByCategory.get(category.id) ?? 0;
          const spentCents = spentByCategory.get(category.id) ?? 0;
          return plannedCents > 0 || spentCents > 0;
        })
        .map((category) => ({
          categoryId: category.id,
          categoryName: category.name,
          icon: category.icon,
          color: category.color,
          savings: savingsIds.has(category.id),
          plannedCents: plannedByCategory.get(category.id) ?? 0,
          spentCents: spentByCategory.get(category.id) ?? 0,
        }));
      const categoryIds = new Set(
        categoryInputs.map((category) => category.categoryId),
      );
      for (const budget of loadedPlan.budgets) {
        if (!categoryIds.has(budget.categoryId)) {
          categoryInputs.push({
            categoryId: budget.categoryId,
            categoryName: `Categoria ${budget.categoryId}`,
            savings: savingsIds.has(budget.categoryId),
            plannedCents: budget.plannedCents,
            spentCents: spentByCategory.get(budget.categoryId) ?? 0,
          });
        }
      }
      for (const expense of loadedReport.categories) {
        if (!categoryIds.has(expense.categoryId)) {
          categoryInputs.push({
            categoryId: expense.categoryId,
            categoryName: expense.categoryName,
            savings: savingsIds.has(expense.categoryId),
            plannedCents: plannedByCategory.get(expense.categoryId) ?? 0,
            spentCents: expense.totalCents,
          });
        }
      }
      setPlan(loadedPlan);
      setTransactions(loadedTransactions);
      setSummary(calculateMonthSummary(loadedPlan.incomeCents, categoryInputs));
      setLoadedMonth(month);
      setShowDetails(false);
      setCopied(!existing);
      setInherited(
        loadedPlan.incomeCents > 0 || loadedPlan.budgets.length > 0,
      );
    } catch {
      if (sequence === loadSequence.current) {
        setError("Não foi possível carregar este mês. Tente novamente.");
      }
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [db, month]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        loadSequence.current += 1;
      };
    }, [load]),
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          accessibilityLabel="Conteúdo do mês"
        >
          <View style={styles.header}>
            <ThemedText type="title" style={styles.title}>
              Mês
            </ThemedText>
          </View>

          <View
            style={[
              styles.monthSelector,
              { backgroundColor: colors.backgroundElement },
            ]}
          >
            <Pressable
              onPress={() => changeMonth(shiftMonth(month, -1))}
              accessibilityRole="button"
              accessibilityLabel="Mês anterior"
              style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
            >
              <ThemedText type="subtitle" style={styles.arrowText}>
                ‹
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => {
                setPickerYear(Number(month.slice(0, 4)));
                setShowMonthPicker(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Selecionar mês, ${monthLabel(month)}`}
              style={styles.selectedMonth}
            >
              <ThemedText type="subtitle" style={styles.monthText}>
                {capitalize(MONTH_NAMES[Number(month.slice(5, 7)) - 1])}
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                {month.slice(0, 4)}
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => changeMonth(shiftMonth(month, 1))}
              accessibilityRole="button"
              accessibilityLabel="Próximo mês"
              style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
            >
              <ThemedText type="subtitle" style={styles.arrowText}>
                ›
              </ThemedText>
            </Pressable>
          </View>

          {showMonthPicker ? (
            <View
              style={[
                styles.webPicker,
                { backgroundColor: colors.backgroundElement },
              ]}
            >
              <View style={styles.yearSelector}>
                <Pressable
                  onPress={() => setPickerYear((year) => year - 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Ano anterior"
                  style={styles.yearArrow}
                >
                  <ThemedText type="subtitle" style={styles.arrowText}>
                    ‹
                  </ThemedText>
                </Pressable>
                <ThemedText type="subtitle" style={styles.yearText}>
                  {pickerYear}
                </ThemedText>
                <Pressable
                  onPress={() => setPickerYear((year) => year + 1)}
                  accessibilityRole="button"
                  accessibilityLabel="Próximo ano"
                  style={styles.yearArrow}
                >
                  <ThemedText type="subtitle" style={styles.arrowText}>
                    ›
                  </ThemedText>
                </Pressable>
              </View>
              <View style={styles.monthGrid}>
                {MONTH_NAMES.map((name, index) => {
                  const value = `${pickerYear}-${String(index + 1).padStart(2, "0")}`;
                  const selected = value === month;
                  return (
                  <Pressable
                    key={name}
                    onPress={() => {
                      changeMonth(value);
                      setShowMonthPicker(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Selecionar ${name} de ${pickerYear}`}
                    accessibilityState={{ selected }}
                    style={[
                      styles.monthChoice,
                      selected && { backgroundColor: colors.text },
                    ]}
                  >
                    <ThemedText
                      style={selected ? { color: colors.background } : undefined}
                    >
                      {capitalize(name.slice(0, 3))}
                    </ThemedText>
                  </Pressable>
                  );
                })}
              </View>
              <Pressable
                onPress={() => setShowMonthPicker(false)}
                accessibilityRole="button"
                accessibilityLabel="Fechar seletor de mês"
                style={styles.closePicker}
              >
                <ThemedText themeColor="textSecondary">Fechar</ThemedText>
              </Pressable>
            </View>
          ) : null}

          {loading ? (
            <ActivityIndicator
              accessibilityLabel="Carregando mês"
              color={colors.text}
              style={styles.loader}
            />
          ) : error ? (
            <View style={styles.stateBlock}>
              <ThemedText accessibilityRole="alert" style={styles.error}>
                {error}
              </ThemedText>
              <Pressable
                onPress={() => void load()}
                accessibilityRole="button"
                accessibilityLabel="Tentar carregar o mês novamente"
                style={styles.secondaryButton}
              >
                <ThemedText>Tentar novamente</ThemedText>
              </Pressable>
            </View>
          ) : plan ? (
            <Animated.View
              key={month}
              style={[
                styles.monthContent,
                {
                  opacity: monthOpacity,
                  transform: [{ translateX: monthOffset }],
                },
              ]}
            >
              {copied ? (
                <View
                  style={[
                    styles.notice,
                    { backgroundColor: colors.backgroundSelected },
                  ]}
                >
                  <View style={styles.noticeCopy}>
                    <ThemedText type="smallBold">
                      {inherited
                        ? "Renda e planejado copiados do mês anterior."
                        : "Mês novo: defina a renda e o planejado."}
                    </ThemedText>
                    <ThemedText themeColor="textSecondary">
                      Ajuste os valores deste mês quando quiser.
                    </ThemedText>
                  </View>
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/planejamento",
                        params: { month },
                      } as never)
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Ajustar renda e planejados"
                    style={styles.adjustButton}
                  >
                    <ThemedText type="smallBold">Ajustar</ThemedText>
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.quickLinks}>
                <Pressable
                  onPress={() => router.push("/explore")}
                  accessibilityRole="button"
                  accessibilityLabel="Ver e editar gastos"
                  style={[
                    styles.quickLink,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <ThemedText type="smallBold">Gastos</ThemedText>
                </Pressable>
                <Pressable
                  onPress={() => router.push("/categorias")}
                  accessibilityRole="button"
                  accessibilityLabel="Gerenciar categorias"
                  style={[
                    styles.quickLink,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <ThemedText type="smallBold">Categorias</ThemedText>
                </Pressable>
                <Pressable
                  onPress={() => router.push("/mensalidades" as never)}
                  accessibilityRole="button"
                  accessibilityLabel="Ver mensalidades"
                  style={[
                    styles.quickLink,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <ThemedText type="smallBold">Mensalidades</ThemedText>
                </Pressable>
                <Pressable
                  onPress={() => router.push("/parcelamentos" as never)}
                  accessibilityRole="button"
                  accessibilityLabel="Ver parcelamentos"
                  style={[
                    styles.quickLink,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <ThemedText type="smallBold">Parcelamentos</ThemedText>
                </Pressable>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/planejamento",
                      params: { month },
                    } as never)
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Ajustar renda e planejados do mês"
                  style={[
                    styles.quickLink,
                    { backgroundColor: colors.backgroundElement },
                  ]}
                >
                  <ThemedText type="smallBold">Planejamento</ThemedText>
                </Pressable>
              </View>

              {summary ? (
                <>
                  <Pressable
                    onPress={() => setShowDetails((current) => !current)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showDetails
                        ? "Ocultar detalhe do mês"
                        : "Ver detalhe do mês"
                    }
                    accessibilityState={{ expanded: showDetails }}
                    style={[
                      styles.summaryCard,
                      { backgroundColor: colors.backgroundElement },
                    ]}
                  >
                    <ThemedText themeColor="textSecondary">
                      Livre para gastar
                    </ThemedText>
                    <ThemedText type="title" style={styles.freeAmount}>
                      {formatCents(summary.freeToSpendCents)}
                    </ThemedText>
                    <ThemedText themeColor="textSecondary">
                      Gastos {formatCents(summary.spentCents)}
                    </ThemedText>
                    <View style={styles.summaryDetails}>
                      <ThemedText themeColor="textSecondary">Renda</ThemedText>
                      <ThemedText>
                        {formatCents(summary.incomeCents)}
                      </ThemedText>
                    </View>
                  </Pressable>

                  {showDetails ? (
                    <View
                      style={[
                        styles.detailsCard,
                        { backgroundColor: colors.backgroundElement },
                      ]}
                    >
                      <View style={styles.summaryDetails}>
                        <ThemedText themeColor="textSecondary">
                          Renda
                        </ThemedText>
                        <ThemedText>
                          {formatCents(summary.incomeCents)}
                        </ThemedText>
                      </View>
                      <View style={styles.summaryDetails}>
                        <ThemedText themeColor="textSecondary">
                          Planejado
                        </ThemedText>
                        <ThemedText>
                          {formatCents(summary.plannedCents)}
                        </ThemedText>
                      </View>
                      <View style={styles.summaryDetails}>
                        <ThemedText themeColor="textSecondary">
                          Gastos
                        </ThemedText>
                        <ThemedText>
                          {formatCents(summary.spentCents)}
                        </ThemedText>
                      </View>
                      <View style={styles.summaryDetails}>
                        <ThemedText themeColor="textSecondary">
                          Diferença
                        </ThemedText>
                        <ThemedText>
                          {formatCents(summary.differenceCents)}
                        </ThemedText>
                      </View>
                      <View style={styles.summaryDetails}>
                        <ThemedText themeColor="textSecondary">
                          Não planejado
                        </ThemedText>
                        <ThemedText>
                          {formatCents(summary.unplannedCents)}
                        </ThemedText>
                      </View>
                    </View>
                  ) : null}

                  <ThemedText type="subtitle" style={styles.sectionTitle}>
                    Categorias
                  </ThemedText>
                  {summary.categories.map((category) => {
                    if (category.collapsed) {
                      return (
                        <Pressable
                          key={category.categoryId}
                          onPress={() =>
                            router.push({
                              pathname: "/explore",
                              params: {
                                month,
                                categoryId: String(category.categoryId),
                              },
                            } as never)
                          }
                          accessibilityRole="button"
                          accessibilityLabel={`Abrir gastos da categoria ${category.categoryName} no mês`}
                          style={[
                            styles.collapsedCategory,
                            { backgroundColor: colors.backgroundElement },
                          ]}
                        >
                          <View style={styles.categoryName}>
                            {category.icon ? (
                              <CategoryIcon
                                icon={category.icon}
                                color={category.color ?? ""}
                                size={18}
                              />
                            ) : null}
                            <ThemedText numberOfLines={1} style={styles.nameText}>
                              {category.categoryName}
                            </ThemedText>
                          </View>
                          <ThemedText
                            themeColor="textSecondary"
                            style={styles.collapsedStatus}
                          >
                            Sem valores no mês
                          </ThemedText>
                        </Pressable>
                      );
                    }
                    const status = categoryStatus(
                      category.savings,
                      category.differenceCents,
                    );
                    const over = status.over;
                    const progress =
                      category.plannedCents > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (category.spentCents / category.plannedCents) *
                                100,
                            ),
                          )
                        : 0;
                    return (
                      <Pressable
                        key={category.categoryId}
                        onPress={() =>
                          router.push({
                            pathname: "/explore",
                            params: {
                              month,
                              categoryId: String(category.categoryId),
                            },
                          } as never)
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Abrir gastos da categoria ${category.categoryName} no mês`}
                        style={[
                          styles.categoryCard,
                          { backgroundColor: colors.backgroundElement },
                        ]}
                      >
                        <View style={styles.categoryHeader}>
                          <View style={styles.categoryName}>
                            {category.icon ? (
                              <CategoryIcon
                                icon={category.icon}
                                color={category.color ?? ""}
                                size={20}
                              />
                            ) : null}
                            <ThemedText type="smallBold">
                              {category.categoryName}
                            </ThemedText>
                          </View>
                          <ThemedText
                            type="smallBold"
                            style={
                              over
                                ? styles.overText
                                : category.savings
                                  ? styles.savingsText
                                  : undefined
                            }
                          >
                            {status.text}
                          </ThemedText>
                        </View>
                        {category.plannedCents > 0 ? (
                          <View
                            style={[
                              styles.progressTrack,
                              { backgroundColor: colors.backgroundSelected },
                            ]}
                            accessibilityLabel={`${progress}% do planejado usado`}
                          >
                            <View
                              style={[
                                styles.progressFill,
                                {
                                  width: `${progress}%`,
                                  backgroundColor: over
                                    ? "#C62828"
                                    : category.savings
                                      ? "#18794E"
                                      : category.color ?? colors.text,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                        <ThemedText themeColor="textSecondary" type="small">
                          {category.plannedCents > 0
                            ? `${formatCents(category.spentCents)} de ${formatCents(category.plannedCents)}`
                            : `${formatCents(category.spentCents)} · sem planejado`}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </>
              ) : null}

              <View style={styles.sectionHeader}>
                <ThemedText type="subtitle" style={styles.sectionTitle}>
                  Gastos do mês
                </ThemedText>
                {transactions.length > 0 ? (
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/explore",
                        params: { month },
                      } as never)
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Ver todos os gastos do mês"
                    style={styles.headerLink}
                  >
                    <ThemedText themeColor="textSecondary">
                      Ver todos ({transactions.length})
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
              {transactions.length === 0 ? (
                <ThemedText themeColor="textSecondary">
                  Nenhum gasto neste mês.
                </ThemedText>
              ) : (
                transactions.slice(0, 5).map((transaction) => (
                  <View
                    key={transaction.id}
                    style={[
                      styles.transaction,
                      { backgroundColor: colors.backgroundElement },
                    ]}
                    accessibilityLabel={`${transaction.description || transaction.categoryName}, ${formatCents(transaction.valueCents)}, ${formatDateForDisplay(transaction.date)}`}
                  >
                    <View style={styles.transactionDetails}>
                      <ThemedText type="smallBold">
                        {transaction.description || transaction.categoryName}
                      </ThemedText>
                      <ThemedText themeColor="textSecondary">
                        {formatDateForDisplay(transaction.date)}
                      </ThemedText>
                    </View>
                    <ThemedText type="smallBold">
                      {formatCents(transaction.valueCents)}
                    </ThemedText>
                  </View>
                ))
              )}
            </Animated.View>
          ) : null}
        </ScrollView>
        <Pressable
          onPress={() => router.push("/lancamento" as never)}
          accessibilityRole="button"
          accessibilityLabel="Adicionar gasto"
          style={({ pressed }) => [
            styles.addButton,
            { backgroundColor: colors.text },
            pressed && styles.pressedAddButton,
          ]}
        >
          <ThemedText
            style={[styles.addButtonText, { color: colors.background }]}
          >
            +
          </ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: 112, gap: Spacing.three },
  monthContent: { gap: Spacing.three },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 36, lineHeight: 42 },
  headerLink: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
  },
  monthSelector: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
  },
  arrow: {
    width: 52,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.72 },
  arrowText: { fontSize: 36, lineHeight: 42 },
  selectedMonth: {
    flex: 1,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  monthText: { fontSize: 20, lineHeight: 26 },
  loader: { marginTop: Spacing.five },
  stateBlock: { gap: Spacing.two },
  notice: {
    minHeight: 72,
    borderRadius: 12,
    padding: Spacing.three,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  noticeCopy: { flex: 1, gap: Spacing.one },
  adjustButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
  },
  quickLinks: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  quickLink: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: Spacing.three,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryCard: {
    minHeight: 120,
    borderRadius: 16,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  freeAmount: { fontSize: 36, lineHeight: 42 },
  detailsCard: { borderRadius: 16, padding: Spacing.four, gap: Spacing.two },
  summaryDetails: {
    minHeight: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  categoryCard: {
    minHeight: 72,
    borderRadius: 12,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  collapsedCategory: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  overText: { color: "#C62828" },
  savingsText: { color: "#18794E" },
  collapsedStatus: { flexShrink: 0 },
  nameText: { flexShrink: 1 },
  categoryName: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  progressTrack: { height: 8, borderRadius: 4, overflow: "hidden" },
  progressFill: { height: 8, borderRadius: 4 },
  sectionTitle: { fontSize: 22, lineHeight: 28, marginTop: Spacing.two },
  transaction: {
    minHeight: 60,
    borderRadius: 12,
    padding: Spacing.three,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  transactionDetails: { gap: Spacing.one },
  error: { color: "#c62828" },
  secondaryButton: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: Spacing.two,
  },
  webPicker: { borderRadius: 16, padding: Spacing.three, gap: Spacing.two },
  yearSelector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  yearArrow: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  yearText: { fontSize: 24, lineHeight: 30 },
  monthGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  monthChoice: {
    minHeight: 44,
    minWidth: "30%",
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
    borderRadius: 10,
  },
  closePicker: {
    minHeight: 44,
    alignSelf: "flex-end",
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
  },
  addButton: {
    position: "absolute",
    right: Spacing.four,
    bottom: Platform.OS === "web" ? 96 : Spacing.three,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  pressedAddButton: { opacity: 0.82, transform: [{ scale: 0.96 }] },
  addButtonText: { fontSize: 36, lineHeight: 42, fontWeight: "400" },
});
