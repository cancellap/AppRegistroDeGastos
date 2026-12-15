import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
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
  previewMonth,
  getTransactionsForMonth,
  type MonthlyPlan,
  type Transaction,
} from "@/../src/db";
import { formatDateForDisplay, localDateString } from "@/../src/domain/date";
import { formatCents } from "@/../src/domain/money";
import {
  calculateMonthSummary,
  isValidMonthString,
  monthFromDate,
  type MonthCategorySummaryInput,
  type MonthSummary,
} from "@/../src/domain/month";
import { budgetAlerts, donutSlices } from "@/../src/domain/insights";
import { getReminder, reminderSupported } from "@/../src/notifications/reminder";
import { formatTime } from "@/../src/notifications/time";
import { useAppLockStore } from "@/../src/stores/app-lock";
import type { SymbolViewProps } from "expo-symbols";

import { AppIcon } from "@/components/app-icon";
import { CategoryIcon } from "@/components/category-icon";
import { Donut, sliceColor } from "@/components/charts/donut";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { AddExpenseButton } from "@/components/ui/add-expense-button";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUpCents } from "@/components/ui/count-up";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  Colors,
  MaxContentWidth,
  Radius,
  ScreenPadding,
  Spacing,
} from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { reportError } from "@/../src/feedback/error-log";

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
  const lockEnabled = useAppLockStore((state) => state.enabled);
  // Tocar no resumo do mês (Card 12) abre a aba já no mês resumido.
  const { mes: monthParam } = useLocalSearchParams<{ mes?: string }>();
  const [appliedMonthParam, setAppliedMonthParam] = useState<string | undefined>(undefined);
  if (monthParam !== appliedMonthParam) {
    setAppliedMonthParam(monthParam);
    if (monthParam && isValidMonthString(monthParam)) setMonth(monthParam);
  }
  const [plan, setPlan] = useState<MonthlyPlan | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [inherited, setInherited] = useState(false);
  const [preview, setPreview] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(month.slice(0, 4)));
  const reduceMotion = useReducedMotion();
  const [monthOpacity] = useState(() => new Animated.Value(0));
  const [monthOffset] = useState(() => new Animated.Value(16));
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const loadSequence = useRef(0);
  const [reminder, setReminder] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getReminder()
        .then((time) => {
          if (active) setReminder(time ? formatTime(time) : null);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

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
      } catch (cause) {
        reportError("Mês: lançar mensalidades", cause);
        // Uma falha aqui não impede de ver o mês; tenta de novo no próximo foco.
      }
      const currentMonth = monthFromDate(localDateString());
      const existing = await getMonth(db, month);
      // Mês futuro só é mostrado como prévia: criá-lo agora congelaria uma
      // cópia do plano de hoje. Ele nasce quando chegar ou quando for planejado.
      const future = !existing && month > currentMonth;
      const loadedPlan =
        existing ??
        (future
          ? (await previewMonth(db, month)).plan
          : await getOrCreateMonth(db, month));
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
      setPreview(future);
      setInherited(
        loadedPlan.incomeCents > 0 || loadedPlan.budgets.length > 0,
      );
    } catch (cause) {
      reportError("Mês: carregar", cause);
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

  const shortcuts: {
    label: string;
    accessibilityLabel: string;
    icon: SymbolViewProps["name"];
    onPress: () => void;
  }[] = [
    {
      label: "Gastos",
      accessibilityLabel: "Ver e editar gastos",
      icon: { ios: "list.bullet.rectangle", android: "receipt_long", web: "receipt_long" },
      onPress: () => router.push("/explore"),
    },
    {
      label: "Planejar",
      accessibilityLabel: "Ajustar renda e planejados do mês",
      icon: { ios: "target", android: "track_changes", web: "track_changes" },
      onPress: () =>
        router.push({ pathname: "/planejamento", params: { month } } as never),
    },
    {
      label: "Mensais",
      accessibilityLabel: "Ver mensalidades",
      icon: { ios: "arrow.triangle.2.circlepath", android: "autorenew", web: "autorenew" },
      onPress: () => router.push("/mensalidades" as never),
    },
    {
      label: "Parcelas",
      accessibilityLabel: "Ver parcelamentos",
      icon: { ios: "creditcard", android: "credit_card", web: "credit_card" },
      onPress: () => router.push("/parcelamentos" as never),
    },
    {
      label: "Categorias",
      accessibilityLabel: "Gerenciar categorias",
      icon: { ios: "tag", android: "sell", web: "sell" },
      onPress: () => router.push("/categorias"),
    },
  ];

  const alerts = summary ? budgetAlerts(summary.categories) : [];
  const chartSlices = summary
    ? donutSlices(
        summary.categories.map((category) => ({
          key: String(category.categoryId),
          label: category.categoryName,
          cents: category.spentCents,
          color: category.color ?? null,
        })),
        5,
      )
    : [];

  const usedPercent =
    summary && summary.plannedCents > 0
      ? Math.round((summary.spentCents / summary.plannedCents) * 100)
      : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <ScrollView
          contentContainerStyle={styles.content}
          accessibilityLabel="Conteúdo do mês"
        >
          <View style={styles.header}>
            <Pressable
              onPress={() => {
                setPickerYear(Number(month.slice(0, 4)));
                setShowMonthPicker((open) => !open);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Selecionar mês, ${monthLabel(month)}`}
              accessibilityState={{ expanded: showMonthPicker }}
              style={({ pressed }) => [styles.selectedMonth, pressed && styles.pressed]}
            >
              <View style={styles.monthTitleRow}>
                <ThemedText type="title">
                  {capitalize(MONTH_NAMES[Number(month.slice(5, 7)) - 1])}
                </ThemedText>
                <AppIcon
                  name={{ ios: "chevron.down", android: "expand_more", web: "expand_more" }}
                  color={colors.textSecondary}
                  size={18}
                />
              </View>
              <ThemedText themeColor="textSecondary" type="small">
                {month.slice(0, 4)}
              </ThemedText>
            </Pressable>
            <View style={styles.arrows}>
              <IconButton
                onPress={() => router.push({ pathname: "/explore", params: { busca: "1" } } as never)}
                accessibilityLabel="Buscar gastos"
                icon={{ ios: "magnifyingglass", android: "search", web: "search" }}
              />
              <IconButton
                onPress={() => changeMonth(shiftMonth(month, -1))}
                accessibilityLabel="Mês anterior"
                icon={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }}
              />
              <IconButton
                onPress={() => changeMonth(shiftMonth(month, 1))}
                accessibilityLabel="Próximo mês"
                icon={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
              />
            </View>
          </View>

          {showMonthPicker ? (
            <Card style={styles.picker}>
              <View style={styles.yearSelector}>
                <IconButton
                  onPress={() => setPickerYear((year) => year - 1)}
                  accessibilityLabel="Ano anterior"
                  icon={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }}
                  style={{ backgroundColor: colors.background }}
                />
                <ThemedText type="subtitle">{pickerYear}</ThemedText>
                <IconButton
                  onPress={() => setPickerYear((year) => year + 1)}
                  accessibilityLabel="Próximo ano"
                  icon={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                  style={{ backgroundColor: colors.background }}
                />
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
                      style={({ pressed }) => [
                        styles.monthChoice,
                        { backgroundColor: selected ? colors.accent : colors.background },
                        pressed && styles.pressed,
                      ]}
                    >
                      <ThemedText
                        type={selected ? "smallBold" : "small"}
                        style={selected ? { color: colors.onAccent } : undefined}
                      >
                        {capitalize(name.slice(0, 3))}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
              <Button
                variant="ghost"
                label="Fechar"
                accessibilityLabel="Fechar seletor de mês"
                onPress={() => setShowMonthPicker(false)}
                style={styles.closePicker}
              />
            </Card>
          ) : null}

          {/* Ao voltar para a tela o mês recarrega por baixo, sem trocar
              o conteúdo por um carregando (isso fazia a tela piscar e o
              valor contar do zero de novo). */}
          {loading && loadedMonth !== month ? (
            <ActivityIndicator
              accessibilityLabel="Carregando mês"
              color={colors.text}
              style={styles.loader}
            />
          ) : error ? (
            <Card style={styles.stateBlock}>
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
              <Button
                label="Tentar novamente"
                accessibilityLabel="Tentar carregar o mês novamente"
                onPress={() => void load()}
                variant="primary"
                style={styles.alignStart}
              />
            </Card>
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
              {summary ? (
                <Pressable
                  onPress={() => setShowDetails((current) => !current)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showDetails ? "Ocultar detalhe do mês" : "Ver detalhe do mês"
                  }
                  accessibilityState={{ expanded: showDetails }}
                  style={({ pressed }) => [
                    styles.hero,
                    { backgroundColor: colors.accent },
                    pressed && styles.heroPressed,
                  ]}
                >
                  <View style={styles.heroTop}>
                    <ThemedText type="smallBold" style={styles.onAccentMuted}>
                      Livre para gastar
                    </ThemedText>
                    <AppIcon
                      name={
                        showDetails
                          ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
                          : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
                      }
                      color={Colors.light.onAccent}
                      size={18}
                    />
                  </View>
                  <CountUpCents
                    cents={summary.freeToSpendCents}
                    type="display"
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={[
                      styles.onAccent,
                      styles.tabular,
                      summary.freeToSpendCents < 0 && { color: Colors.light.danger },
                    ]}
                  />
                  {usedPercent !== null ? (
                    <ProgressBar
                      value={usedPercent}
                      color={Colors.light.onAccent}
                      trackColor="rgba(23, 24, 27, 0.14)"
                      height={10}
                      accessibilityLabel={`${usedPercent}% do planejado usado`}
                    />
                  ) : null}
                  <View style={styles.heroStats}>
                    <View style={styles.heroStat}>
                      <ThemedText type="caption" style={styles.onAccentMuted}>
                        Renda
                      </ThemedText>
                      <ThemedText type="defaultSemiBold" style={styles.onAccent}>
                        {formatCents(summary.incomeCents)}
                      </ThemedText>
                    </View>
                    <View style={styles.heroStat}>
                      <ThemedText type="caption" style={styles.onAccentMuted}>
                        Gastos
                      </ThemedText>
                      <ThemedText type="defaultSemiBold" style={styles.onAccent}>
                        {formatCents(summary.spentCents)}
                      </ThemedText>
                    </View>
                    {usedPercent !== null ? (
                      <View style={styles.heroStatEnd}>
                        <ThemedText type="caption" style={styles.onAccentMuted}>
                          Usado do plano
                        </ThemedText>
                        <ThemedText type="defaultSemiBold" style={styles.onAccent}>
                          {usedPercent}%
                        </ThemedText>
                      </View>
                    ) : null}
                  </View>
                  {showDetails ? (
                    <View style={[styles.details, { borderTopColor: "rgba(23, 24, 27, 0.15)" }]}>
                      {[
                        ["Planejado", summary.plannedCents],
                        ["Diferença", summary.differenceCents],
                        ["Não planejado", summary.unplannedCents],
                      ].map(([label, value]) => (
                        <View key={label} style={styles.detailRow}>
                          <ThemedText type="small" style={styles.onAccentMuted}>
                            {label}
                          </ThemedText>
                          <ThemedText type="smallBold" style={styles.onAccent}>
                            {formatCents(value as number)}
                          </ThemedText>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              ) : null}

              {copied ? (
                <Card style={styles.notice}>
                  <View style={styles.noticeCopy}>
                    <ThemedText type="smallBold">
                      {preview
                        ? inherited
                          ? "Prévia com a renda e o planejado do mês anterior."
                          : "Prévia: este mês ainda não tem renda nem planejado."
                        : inherited
                          ? "Renda e planejado copiados do mês anterior."
                          : "Mês novo: defina a renda e o planejado."}
                    </ThemedText>
                    <ThemedText themeColor="textSecondary" type="small">
                      {preview
                        ? "O mês é criado quando chegar ou quando você ajustar."
                        : "Ajuste os valores deste mês quando quiser."}
                    </ThemedText>
                  </View>
                  <Button
                    label="Ajustar"
                    variant="accent"
                    accessibilityLabel="Ajustar renda e planejados"
                    onPress={() =>
                      router.push({
                        pathname: "/planejamento",
                        params: { month },
                      } as never)
                    }
                  />
                </Card>
              ) : null}

              {alerts.length > 0 && !preview ? (
                <Card style={styles.alerts} accessibilityRole="summary">
                  <View style={styles.alertsHeader}>
                    <View style={[styles.alertIcon, { backgroundColor: colors.accent }]}>
                      <AppIcon
                        name={{ ios: "exclamationmark", android: "priority_high", web: "priority_high" }}
                        color={colors.onAccent}
                        size={16}
                      />
                    </View>
                    <ThemedText type="smallBold" style={styles.flexShrink}>
                      {alerts.length === 1
                        ? "Uma categoria perto do limite"
                        : `${alerts.length} categorias perto do limite`}
                    </ThemedText>
                  </View>
                  {alerts.slice(0, 3).map((alert) => (
                    <Pressable
                      key={alert.categoryId}
                      onPress={() =>
                        router.push({
                          pathname: "/explore",
                          params: { month, categoryId: String(alert.categoryId) },
                        } as never)
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${alert.categoryName}: ${alert.percent}% do planejado${alert.over ? ", passou do limite" : ""}. Ver gastos`}
                      style={({ pressed }) => [styles.alertRow, pressed && styles.pressed]}
                    >
                      <ThemedText type="small" numberOfLines={1} style={styles.flexShrink}>
                        {alert.categoryName}
                      </ThemedText>
                      <ThemedText
                        type="smallBold"
                        style={[styles.tabular, { color: alert.over ? colors.danger : colors.text }]}
                      >
                        {alert.over ? `passou · ${alert.percent}%` : `${alert.percent}%`}
                      </ThemedText>
                    </Pressable>
                  ))}
                </Card>
              ) : null}

              <View style={styles.shortcuts}>
                {shortcuts.map((shortcut) => (
                  <Pressable
                    key={shortcut.label}
                    onPress={shortcut.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={shortcut.accessibilityLabel}
                    style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}
                  >
                    <View
                      style={[
                        styles.shortcutIcon,
                        { backgroundColor: colors.backgroundElement },
                      ]}
                    >
                      <AppIcon name={shortcut.icon} color={colors.text} size={22} />
                    </View>
                    <ThemedText type="caption" numberOfLines={1} style={styles.shortcutLabel}>
                      {shortcut.label}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>

              {chartSlices.length > 0 ? (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: "/graficos", params: { month } } as never)
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Ver gráficos do mês"
                  style={({ pressed }) => [
                    styles.chartCard,
                    { backgroundColor: colors.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <Donut slices={chartSlices} size={84} thickness={12} />
                  <View style={styles.chartLegend}>
                    <ThemedText type="smallBold">Para onde foi o dinheiro</ThemedText>
                    {chartSlices.slice(0, 3).map((slice) => (
                      <View key={slice.key} style={styles.chartLegendRow}>
                        <View
                          style={[
                            styles.swatch,
                            { backgroundColor: sliceColor(slice, colors.textSecondary) },
                          ]}
                        />
                        <ThemedText
                          type="caption"
                          themeColor="textSecondary"
                          numberOfLines={1}
                          style={styles.flexShrink}
                        >
                          {slice.label}
                        </ThemedText>
                        <ThemedText type="caption" style={[styles.pushRight, styles.tabular]}>
                          {Math.round(slice.share * 100)}%
                        </ThemedText>
                      </View>
                    ))}
                  </View>
                  <AppIcon
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
              ) : null}

              {summary ? (
                <>
                  <ThemedText type="subtitle" style={styles.sectionTitle}>
                    Categorias
                  </ThemedText>
                  <Card style={styles.list}>
                    {summary.categories.map((category, index) => {
                      const divider = index > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: colors.border,
                      };
                      const openCategory = () =>
                        router.push({
                          pathname: "/explore",
                          params: {
                            month,
                            categoryId: String(category.categoryId),
                          },
                        } as never);
                      const icon = (
                        <View
                          style={[
                            styles.categoryIcon,
                            {
                              backgroundColor: category.color
                                ? `${category.color}1F`
                                : colors.backgroundSelected,
                            },
                          ]}
                        >
                          {category.icon ? (
                            <CategoryIcon
                              icon={category.icon}
                              color={category.color ?? ""}
                              size={18}
                            />
                          ) : null}
                        </View>
                      );
                      if (category.collapsed) {
                        return (
                          <Pressable
                            key={category.categoryId}
                            onPress={openCategory}
                            accessibilityRole="button"
                            accessibilityLabel={`Abrir gastos da categoria ${category.categoryName} no mês`}
                            style={({ pressed }) => [
                              styles.row,
                              divider,
                              pressed && styles.pressed,
                            ]}
                          >
                            {icon}
                            <ThemedText numberOfLines={1} style={styles.flexShrink}>
                              {category.categoryName}
                            </ThemedText>
                            <ThemedText
                              type="small"
                              themeColor="textSecondary"
                              style={styles.pushRight}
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
                                (category.spentCents / category.plannedCents) * 100,
                              ),
                            )
                          : 0;
                      const statusColor = over
                        ? colors.danger
                        : category.savings
                          ? colors.success
                          : colors.textSecondary;
                      return (
                        <Pressable
                          key={category.categoryId}
                          onPress={openCategory}
                          accessibilityRole="button"
                          accessibilityLabel={`Abrir gastos da categoria ${category.categoryName} no mês`}
                          style={({ pressed }) => [
                            styles.row,
                            styles.rowTop,
                            divider,
                            pressed && styles.pressed,
                          ]}
                        >
                          {icon}
                          <View style={styles.categoryBody}>
                            <View style={styles.categoryHeader}>
                              <ThemedText
                                type="defaultSemiBold"
                                numberOfLines={1}
                                style={styles.flexShrink}
                              >
                                {category.categoryName}
                              </ThemedText>
                              <ThemedText type="smallBold" style={{ color: statusColor }}>
                                {status.text}
                              </ThemedText>
                            </View>
                            {category.plannedCents > 0 ? (
                              <ProgressBar
                                value={progress}
                                color={
                                  over
                                    ? colors.danger
                                    : category.savings
                                      ? colors.success
                                      : colors.data
                                }
                                trackColor={over ? colors.dangerSoft : colors.dataSoft}
                                accessibilityLabel={`${progress}% do planejado usado`}
                              />
                            ) : null}
                            <ThemedText themeColor="textSecondary" type="caption">
                              {category.plannedCents > 0
                                ? `${formatCents(category.spentCents)} de ${formatCents(category.plannedCents)}`
                                : `${formatCents(category.spentCents)} · sem planejado`}
                            </ThemedText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </Card>
                </>
              ) : null}

              <View style={styles.sectionHeader}>
                <ThemedText type="subtitle" style={styles.sectionTitle}>
                  Gastos do mês
                </ThemedText>
                {transactions.length > 0 ? (
                  <Button
                    variant="ghost"
                    label={
                      <ThemedText type="link" style={{ color: colors.data }}>
                        Ver todos ({transactions.length})
                      </ThemedText>
                    }
                    accessibilityLabel="Ver todos os gastos do mês"
                    onPress={() =>
                      router.push({
                        pathname: "/explore",
                        params: { month },
                      } as never)
                    }
                  />
                ) : null}
              </View>
              {transactions.length === 0 ? (
                <Card>
                  <ThemedText themeColor="textSecondary">
                    Nenhum gasto neste mês.
                  </ThemedText>
                </Card>
              ) : (
                <Card style={styles.list}>
                  {transactions.slice(0, 5).map((transaction, index) => (
                    <View
                      key={transaction.id}
                      style={[
                        styles.row,
                        index > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.border,
                        },
                      ]}
                      accessibilityLabel={`${transaction.description || transaction.categoryName}, ${formatCents(transaction.valueCents)}, ${formatDateForDisplay(transaction.date)}`}
                    >
                      <View style={styles.transactionDetails}>
                        <ThemedText type="defaultSemiBold" numberOfLines={1}>
                          {transaction.description || transaction.categoryName}
                        </ThemedText>
                        <ThemedText themeColor="textSecondary" type="caption">
                          {formatDateForDisplay(transaction.date)}
                        </ThemedText>
                      </View>
                      <ThemedText type="defaultSemiBold" style={styles.amount}>
                        {formatCents(transaction.valueCents)}
                      </ThemedText>
                    </View>
                  ))}
                </Card>
              )}

              {reminderSupported ? (
                <Pressable
                  onPress={() => router.push("/lembrete" as never)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    reminder ? `Lembrete diário às ${reminder}` : "Lembrete diário desligado"
                  }
                  style={({ pressed }) => [
                    styles.dataLink,
                    { backgroundColor: colors.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.dataLinkIcon, { backgroundColor: colors.dataSoft }]}>
                    <AppIcon
                      name={{ ios: "bell", android: "notifications", web: "notifications" }}
                      color={colors.data}
                      size={20}
                    />
                  </View>
                  <View style={styles.dataLinkText}>
                    <ThemedText type="smallBold">Lembretes</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {reminder ? `Todo dia às ${reminder} e resumo do mês` : "Lembrete diário e resumo do mês"}
                    </ThemedText>
                  </View>
                  <AppIcon
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
              ) : null}

              {Platform.OS !== "web" ? (
                <Pressable
                  onPress={() => router.push("/seguranca" as never)}
                  accessibilityRole="button"
                  accessibilityLabel={lockEnabled ? "Segurança. Bloqueio com digital ligado" : "Segurança. Bloqueio com digital desligado"}
                  style={({ pressed }) => [
                    styles.dataLink,
                    reminderSupported && styles.dataLinkFollowing,
                    { backgroundColor: colors.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.dataLinkIcon, { backgroundColor: colors.dataSoft }]}>
                    <AppIcon
                      name={{ ios: "lock", android: "lock", web: "lock" }}
                      color={colors.data}
                      size={20}
                    />
                  </View>
                  <View style={styles.dataLinkText}>
                    <ThemedText type="smallBold">Segurança</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {lockEnabled ? "Bloqueio com digital ligado" : "Bloqueio com digital desligado"}
                    </ThemedText>
                  </View>
                  <AppIcon
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
              ) : null}

              {Platform.OS === "android" ? (
                <Pressable
                  onPress={() => router.push("/widget" as never)}
                  accessibilityRole="button"
                  accessibilityLabel="Widget e atalhos"
                  style={({ pressed }) => [
                    styles.dataLink,
                    styles.dataLinkFollowing,
                    { backgroundColor: colors.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.dataLinkIcon, { backgroundColor: colors.dataSoft }]}>
                    <AppIcon
                      name={{ ios: "square.grid.2x2", android: "widgets", web: "widgets" }}
                      color={colors.data}
                      size={20}
                    />
                  </View>
                  <View style={styles.dataLinkText}>
                    <ThemedText type="smallBold">Widget e atalhos</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      Novo gasto direto da tela inicial
                    </ThemedText>
                  </View>
                  <AppIcon
                    name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => router.push("/dados" as never)}
                accessibilityRole="button"
                accessibilityLabel="Importar da planilha e fazer backup"
                style={({ pressed }) => [
                  styles.dataLink,
                  (reminderSupported || Platform.OS !== "web") && styles.dataLinkFollowing,
                  { backgroundColor: colors.backgroundElement },
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.dataLinkIcon, { backgroundColor: colors.dataSoft }]}>
                  <AppIcon
                    name={{ ios: "square.and.arrow.down", android: "upload_file", web: "upload_file" }}
                    color={colors.data}
                    size={20}
                  />
                </View>
                <View style={styles.dataLinkText}>
                  <ThemedText type="smallBold">Planilha e backup</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Importar da planilha e guardar uma cópia
                  </ThemedText>
                </View>
                <AppIcon
                  name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
                  color={colors.textSecondary}
                  size={18}
                />
              </Pressable>
            </Animated.View>
          ) : null}
        </ScrollView>
        <AddExpenseButton month={month} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.three,
    paddingBottom: 104,
    gap: Spacing.three,
    width: "100%",
    maxWidth: MaxContentWidth,
    alignSelf: "center",
  },
  monthContent: { gap: Spacing.three },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  selectedMonth: { flexShrink: 1, minHeight: 44, justifyContent: "center" },
  monthTitleRow: { flexDirection: "row", alignItems: "center", gap: Spacing.one },
  arrows: { flexDirection: "row", gap: Spacing.two },
  pressed: { opacity: 0.7 },
  loader: { marginTop: Spacing.five },
  stateBlock: { gap: Spacing.three },
  alignStart: { alignSelf: "flex-start" },
  hero: {
    borderRadius: Radius.hero,
    padding: Spacing.four - 2,
    gap: Spacing.three,
  },
  heroPressed: { transform: [{ scale: 0.99 }], opacity: 0.95 },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: -Spacing.two,
  },
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  heroStats: { flexDirection: "row", gap: Spacing.two },
  heroStat: { flex: 1 },
  // "Usado do plano" ocupa só o necessário, para Renda e Gastos caberem numa linha.
  heroStatEnd: { alignItems: "flex-end" },
  details: {
    borderTopWidth: 1,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  detailRow: {
    minHeight: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  notice: { flexDirection: "row", alignItems: "center", gap: Spacing.three },
  noticeCopy: { flex: 1, gap: Spacing.half },
  shortcuts: { flexDirection: "row", justifyContent: "space-between" },
  shortcut: { flex: 1, maxWidth: 76, alignItems: "center", gap: Spacing.two - 2 },
  shortcutIcon: {
    width: 56,
    height: 56,
    borderRadius: Radius.medium + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutLabel: { fontSize: 12 },
  dataLink: {
    minHeight: 64,
    marginTop: Spacing.four,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  dataLinkIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: "center",
    justifyContent: "center",
  },
  dataLinkText: { flex: 1, gap: 2 },
  dataLinkFollowing: { marginTop: -Spacing.one },
  tabular: { fontVariant: ["tabular-nums"] },
  alerts: { gap: Spacing.one, paddingVertical: Spacing.three - 4 },
  alertsHeader: { flexDirection: "row", alignItems: "center", gap: Spacing.two, marginBottom: Spacing.one },
  alertIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  alertRow: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingLeft: 26 + Spacing.two,
  },
  chartCard: {
    borderRadius: Radius.large,
    padding: Spacing.three,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  chartLegend: { flex: 1, minWidth: 0, gap: Spacing.one },
  chartLegendRow: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: { marginTop: Spacing.two },
  list: { paddingVertical: Spacing.one },
  row: {
    minHeight: 56,
    paddingVertical: Spacing.two + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three - 4,
  },
  rowTop: { alignItems: "flex-start" },
  categoryIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.small + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryBody: { flex: 1, minWidth: 0, gap: Spacing.two - 2 },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  flexShrink: { flexShrink: 1 },
  pushRight: { marginLeft: "auto" },
  transactionDetails: { flex: 1, minWidth: 0, gap: Spacing.half },
  amount: { fontVariant: ["tabular-nums"] },
  picker: { gap: Spacing.three },
  yearSelector: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthGrid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  monthChoice: {
    minHeight: 44,
    minWidth: "30%",
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.small,
  },
  closePicker: { alignSelf: "flex-end" },
});
