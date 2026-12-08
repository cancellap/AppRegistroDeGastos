import { DateTimePicker } from "@expo/ui/community/datetime-picker";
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
  getCategories,
  getMonth,
  getMonthlyReport,
  getOrCreateMonth,
  getTransactionsForMonth,
  type MonthlyPlan,
  type Transaction,
} from "@/../src/db";
import { formatDateForDisplay, localDateString } from "@/../src/domain/date";
import { formatCents } from "@/../src/domain/money";
import {
  calculateMonthSummary,
  type MonthSummary,
} from "@/../src/domain/month";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Colors, Spacing } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  const names = [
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
  return `${names[Number(monthNumber) - 1]} de ${year}`;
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
      const existing = await getMonth(db, month);
      const loadedPlan = existing ?? (await getOrCreateMonth(db, month));
      const [loadedTransactions, loadedReport, loadedCategories] =
        await Promise.all([
          getTransactionsForMonth(db, month),
          getMonthlyReport(db, month),
          getCategories(db),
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
      const categoryInputs = loadedCategories
        .filter((category) => {
          if (!category.archivedAt) return true;
          const plannedCents = plannedByCategory.get(category.id) ?? 0;
          const spentCents = spentByCategory.get(category.id) ?? 0;
          return plannedCents > 0 || spentCents > 0;
        })
        .map((category) => ({
          categoryId: category.id,
          categoryName: category.name,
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
            <Pressable
              onPress={() => router.push("/categorias")}
              accessibilityRole="button"
              accessibilityLabel="Abrir categorias"
              style={styles.headerLink}
            >
              <ThemedText themeColor="textSecondary">Categorias</ThemedText>
            </Pressable>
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
                {monthLabel(month)}
              </ThemedText>
              <ThemedText themeColor="textSecondary">
                {month.split("-")[0]}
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

          {showMonthPicker && Platform.OS === "web" ? (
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
                {[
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
                ].map((name, index) => (
                  <Pressable
                    key={name}
                    onPress={() => {
                      const nextMonth = `${pickerYear}-${String(index + 1).padStart(2, "0")}`;
                      changeMonth(nextMonth);
                      setShowMonthPicker(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Selecionar ${name} de ${pickerYear}`}
                    style={styles.monthChoice}
                  >
                    <ThemedText>{name}</ThemedText>
                  </Pressable>
                ))}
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
          {showMonthPicker && Platform.OS !== "web" ? (
            <DateTimePicker
              value={new Date(`${month}-01T12:00:00`)}
              mode="date"
              onValueChange={(_event, selectedDate) => {
                if (selectedDate) {
                  const nextMonth = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
                  changeMonth(nextMonth);
                }
                setShowMonthPicker(false);
              }}
              onDismiss={() => setShowMonthPicker(false)}
            />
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
                      Mês novo: confira a renda e os planejados herdados, se
                      houver.
                    </ThemedText>
                    <ThemedText themeColor="textSecondary">
                      Ajuste os valores deste mês.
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
                          <ThemedText>{category.categoryName}</ThemedText>
                          <ThemedText themeColor="textSecondary">
                            Sem planejado e sem gasto
                          </ThemedText>
                        </Pressable>
                      );
                    }
                    const over = category.differenceCents < 0;
                    const remaining = Math.abs(category.differenceCents);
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
                          <ThemedText type="smallBold">
                            {category.categoryName}
                          </ThemedText>
                          <ThemedText
                            type="smallBold"
                            style={over ? styles.overText : undefined}
                          >
                            {over
                              ? `passou ${formatCents(remaining)}`
                              : `sobram ${formatCents(remaining)}`}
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
                                    : colors.text,
                                },
                              ]}
                            />
                          </View>
                        ) : (
                          <ThemedText themeColor="textSecondary">
                            Sem planejado
                          </ThemedText>
                        )}
                      </Pressable>
                    );
                  })}
                </>
              ) : null}

              <ThemedText type="subtitle" style={styles.sectionTitle}>
                Gastos do mês
              </ThemedText>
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
