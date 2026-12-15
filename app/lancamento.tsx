import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import {
  AppState,
  Platform,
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
  getCategoryUsage,
  getDescriptionSuggestions,
  applyRecurringExpenses,
  getLastCategoryId,
  insertInstallmentPurchase,
  insertRecurringTransaction,
  insertTransaction,
  type Category,
  type DescriptionSuggestion,
} from '@/db';
import { formatDateForDisplay, localDateString, shiftDateString } from '@/domain/date';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS, installmentPreview } from '@/domain/installments';
import { isValidMonthString, monthFromDate } from '@/domain/month';
import { alertAfterSave } from '@/domain/insights';
import {
  formatCents,
  formatCentsForInput,
  formatMoneyInputDisplay,
  isPositiveCents,
  parseCents,
} from '@/domain/money';
import { showToast } from '@/feedback/toast';
import { parseCategoryParam } from '@/domain/quick-launch';
import { refreshQuickLaunch } from '@/quick-launch';
import { nextMonth, occurrenceDate } from '@/domain/recurrence';
import { AppIcon } from '@/components/app-icon';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, IconButton } from '@/components/ui/button';
import { ReceiptBanner } from '@/components/receipt/receipt-banner';
import { isReceiptReaderAvailable } from '@/receipt/reader';
import { useReceiptPrefill } from '@/receipt/use-receipt-prefill';
import { fieldStyles } from '@/components/ui/field-styles';
import { MoneyInput } from '@/components/ui/money-input';
import { SwitchTrack } from '@/components/ui/switch-track';
import { FontFamily, MaxContentWidth, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLaunchDateStore } from '@/stores/launch-date';
import { reportError } from '@/feedback/error-log';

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

/** Como na planilha: parcelas vão para a categoria "Parcelas", se existir. */
function isParcelas(category: Category): boolean {
  return category.name.trim().toLowerCase() === 'parcelas';
}

function QuickExpenseForm() {
  const db = useSQLiteContext();
  const inputRef = useRef<ElementRef<typeof TextInput>>(null);
  const colors = useTheme();
  const [value, setValue] = useState('');
  const launchDate = useLaunchDateStore((state) => state.date);
  const today = useLaunchDateStore((state) => state.observedToday);
  const setLaunchDate = useLaunchDateStore((state) => state.setDate);
  // Data lida da notinha (Card 14): vale só para este gasto e não muda a data
  // "fixada" dos próximos lançamentos (Card 02). Escolher outra data a descarta.
  const [receiptDate, setReceiptDate] = useState<string | null>(null);
  const date = receiptDate ?? launchDate;
  const setDate = useCallback(
    (next: string) => {
      setReceiptDate(null);
      setLaunchDate(next);
    },
    [setLaunchDate],
  );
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
  // Aviso de 80% do planejado da categoria, mostrado junto do "Gasto salvo".
  // Muda a cada salvamento para o check animar de novo.
  const [error, setError] = useState('');
  const { receipt, clear: clearReceipt } = useReceiptPrefill(({ reading }) => {
    if (reading.amountCents !== null) setValue(formatCentsForInput(reading.amountCents));
    setReceiptDate(reading.date);
    if (reading.installments !== null) {
      // Compra parcelada na maquininha: liga o Parcelar do Card 06 já com as parcelas.
      setInstallmentsOn(true);
      setRepeatMonthly(false);
      setInstallmentCount(
        Math.min(MAX_INSTALLMENTS, Math.max(MIN_INSTALLMENTS, reading.installments)),
      );
      setFirstNumber(1);
      // Categorias ainda carregando (tela aberta agora): o load marca "Parcelas".
      const parcelas = categories.find(isParcelas);
      if (parcelas) setCategoryId(parcelas.id);
      else parcelasFromReceipt.current = true;
    }
    setError('');
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshToday();
    });
    return () => subscription.remove();
  }, [refreshToday]);

  // Aberto a partir de outro mês na aba Mês: a data começa nesse mês, no mesmo
  // dia de hoje (ou no último dia dele). No mês atual, vale a data guardada.
  const { month: viewedMonth, categoria: categoryParam } = useLocalSearchParams<{
    month?: string;
    categoria?: string;
  }>();
  // Atalho do ícone ou widget (Card 11): a categoria vem marcada uma vez; se a
  // pessoa trocar, voltar para a tela não desfaz a troca.
  const appliedCategoryParam = useRef<string | undefined>(undefined);
  const parcelasFromReceipt = useRef(false);
  useEffect(() => {
    if (!viewedMonth || !isValidMonthString(viewedMonth)) return;
    const { date: current, observedToday } = useLaunchDateStore.getState();
    if (viewedMonth === monthFromDate(observedToday) || monthFromDate(current) === viewedMonth)
      return;
    setLaunchDate(occurrenceDate(viewedMonth, Number(observedToday.slice(8, 10))));
  }, [viewedMonth, setLaunchDate]);

  useFocusEffect(
    useCallback(() => {
      refreshToday();
      let mounted = true;
      async function load() {
        try {
          const active = await getActiveCategories(db);
          const last = await getLastCategoryId(db);
          if (mounted) {
            setCategories(active);
            const fromLink =
              appliedCategoryParam.current === categoryParam
                ? null
                : parseCategoryParam(
                    categoryParam,
                    active.map((item) => item.id),
                  );
            appliedCategoryParam.current = categoryParam;
            const parcelas = parcelasFromReceipt.current ? active.find(isParcelas) : undefined;
            parcelasFromReceipt.current = false;
            setCategoryId(
              (current) =>
                fromLink ??
                parcelas?.id ??
                (active.some((item) => item.id === current)
                  ? current
                  : active.some((item) => item.id === last)
                    ? last
                    : (active[0]?.id ?? null)),
            );
          }
        } catch (cause) {
          reportError('Novo gasto: carregar categorias', cause);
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
    }, [db, refreshToday, categoryParam]),
  );

  useEffect(() => {
    let active = true;
    const query = description.trim();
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
        reportError('Novo gasto: sugestões', cause);
        if (active) setError('Não foi possível carregar as sugestões. Tente novamente.');
      });
    return () => {
      active = false;
    };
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
        // O gasto e a mensalidade já foram salvos; se esse acerto falhar, a aba
        // Mês tenta de novo ao abrir, então não é motivo para avisar erro (e o
        // usuário salvaria de novo, duplicando).
        if (monthFromDate(date) < monthFromDate(today)) {
          try {
            await applyRecurringExpenses(db, monthFromDate(today));
          } catch (error) {
            reportError('Novo gasto: lançar meses seguintes da mensalidade', error);
          }
        }
      } else {
        await insertTransaction(db, cents, categoryId, date, description);
      }
      let note: string | null = null;
      if (!installmentsOn) {
        try {
          const usage = await getCategoryUsage(db, categoryId, monthFromDate(date));
          const name =
            categories.find((category) => category.id === categoryId)?.name ?? 'A categoria';
          note = usage
            ? alertAfterSave(name, usage.spentCents - cents, usage.spentCents, usage.plannedCents)
            : null;
        } catch (cause) {
          reportError('Novo gasto: aviso de orçamento', cause);
          // O aviso é um extra; o gasto já foi salvo.
        }
      }
      // Atalhos e widget seguem as categorias mais usadas e o Livre para gastar.
      void refreshQuickLaunch(db);
      setValue('');
      setDescription('');
      setSuggestions([]);
      setSuggestionsOpen(false);
      const remaining = installmentCount - firstNumber + 1;
      // Aviso visual + vibração de sucesso (o padrão do app para confirmações).
      showToast(
        installmentsOn
          ? {
              message: 'Parcelamento salvo',
              detail: `${remaining === 1 ? '1 parcela' : `${remaining} parcelas`}, até ${monthLabel(addMonths(monthFromDate(date), remaining - 1))}.`,
            }
          : repeatMonthly
            ? {
                message: 'Gasto salvo',
                detail: `Ele se repete todo dia ${Number(date.slice(8, 10))}.${note ? ` ${note}` : ''}`,
              }
            : { message: 'Gasto salvo', detail: note },
      );
      setRepeatMonthly(false);
      setInstallmentsOn(false);
      setInstallmentCount(2);
      setFirstNumber(1);
      setReceiptDate(null);
      clearReceipt();
      inputRef.current?.focus();
    } catch (error) {
      reportError('Novo gasto: salvar', error);
      showToast({
        type: 'error',
        message: __DEV__
          ? `Não foi possível salvar. Tente novamente. (${errorDetail(error)})`
          : 'Não foi possível salvar. Tente novamente.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Carregando" color={colors.text} />;
  }

  const receiptReaderAvailable = isReceiptReaderAvailable();
  // Contorno lima nos campos que vieram da notinha, até a pessoa mudar.
  const amountFromReceipt =
    receipt?.reading.amountCents != null &&
    value === formatCentsForInput(receipt.reading.amountCents);
  const dateFromReceipt = receiptDate !== null;
  const yesterday = shiftDateString(today, -1);
  const customDate = date !== today && date !== yesterday;
  const typedCents = parseCents(value);
  const remainingInstallments = installmentCount - firstNumber + 1;
  const preview =
    installmentsOn && isPositiveCents(typedCents) && typedCents >= installmentCount
      ? installmentPreview(typedCents, installmentCount, firstNumber, formatCents)
      : null;

  function changeCount(next: number) {
    const count = Math.min(MAX_INSTALLMENTS, Math.max(MIN_INSTALLMENTS, next));
    setInstallmentCount(count);
    setFirstNumber((current) => Math.min(current, count));
  }

  function toggleInstallments() {
    const turningOn = !installmentsOn;
    setInstallmentsOn(turningOn);
    setRepeatMonthly(false);
    // Como na planilha: parcelas vão para a categoria "Parcelas", se existir.
    const parcelas = categories.find(isParcelas);
    if (turningOn && parcelas) setCategoryId(parcelas.id);
  }

  function toggleRepeat() {
    setRepeatMonthly((current) => !current);
    setInstallmentsOn(false);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <BackButton label="Fechar" />
            <ThemedText type="subtitle" style={styles.heading}>
              Novo gasto
            </ThemedText>
            {receiptReaderAvailable ? (
              <IconButton
                icon={{ ios: 'doc.text.viewfinder', android: 'receipt_long', web: 'receipt_long' }}
                accessibilityLabel="Ler notinha"
                onPress={() => router.push('/ler-notinha')}
              />
            ) : (
              <View style={styles.headerSpacer} />
            )}
          </View>
          {receipt ? (
            <ReceiptBanner
              reading={receipt.reading}
              photoUri={receipt.photoUri}
              onDismiss={clearReceipt}
            />
          ) : null}
          <View
            style={[
              styles.amountBlock,
              amountFromReceipt && [styles.fromReceipt, { borderColor: colors.accent }],
            ]}
          >
            <ThemedText themeColor="textSecondary" type="small" style={styles.amountLabel}>
              {installmentsOn ? 'Valor total da compra' : 'Valor'}
            </ThemedText>
            <MoneyInput
              ref={inputRef}
              value={value}
              onChangeText={(text) => {
                setValue(text);
                setError('');
              }}
              accessibilityLabel="Valor do gasto"
              returnKeyType="done"
              onSubmitEditing={() => void save()}
              style={[
                styles.valueInput,
                {
                  color: colors.text,
                  fontSize: valueFontSize(formatMoneyInputDisplay(value).length),
                },
              ]}
            />
          </View>

          <ThemedText type="smallBold" style={styles.label}>
            Descrição (opcional)
          </ThemedText>
          <TextInput
            value={description}
            onChangeText={(text) => {
              setDescription(text);
              setSuggestions([]);
              setSuggestionsOpen(true);
              setError('');
            }}
            placeholder="Ex.: mercado"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Descrição do gasto"
            returnKeyType="next"
            style={[
              fieldStyles.input,
              { color: colors.text, backgroundColor: colors.backgroundElement },
            ]}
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

          <ThemedText type="smallBold" style={styles.label}>
            Categoria
          </ThemedText>
          {categories.length === 0 ? (
            <ThemedText themeColor="textSecondary">
              Nenhuma categoria cadastrada. Crie uma categoria para começar.
            </ThemedText>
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
                      { backgroundColor: selected ? colors.accent : colors.backgroundElement },
                    ]}
                  >
                    <CategoryIcon icon={category.icon} color={category.color} size={18} />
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
          )}

          <ThemedText type="smallBold" style={styles.label}>
            Data
          </ThemedText>
          <View
            style={[
              styles.dateOptions,
              { backgroundColor: colors.backgroundElement },
              dateFromReceipt && [styles.fromReceipt, { borderColor: colors.accent }],
            ]}
          >
            <Pressable
              onPress={() => setDate(today)}
              accessibilityRole="button"
              accessibilityLabel="Usar Hoje"
              accessibilityState={{ selected: date === today }}
              style={[styles.dateChoice, date === today && { backgroundColor: colors.accent }]}
            >
              <ThemedText
                type="smallBold"
                style={
                  date === today ? { color: colors.onAccent } : { color: colors.textSecondary }
                }
              >
                Hoje
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setDate(yesterday)}
              accessibilityRole="button"
              accessibilityLabel="Usar Ontem"
              accessibilityState={{ selected: date === yesterday }}
              style={[styles.dateChoice, date === yesterday && { backgroundColor: colors.accent }]}
            >
              <ThemedText
                type="smallBold"
                style={
                  date === yesterday ? { color: colors.onAccent } : { color: colors.textSecondary }
                }
              >
                Ontem
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setShowDatePicker(true)}
              accessibilityRole="button"
              accessibilityLabel={`Abrir calendário. Data ${formatDateForDisplay(date)}`}
              accessibilityState={{ selected: customDate }}
              style={[styles.dateChoice, customDate && { backgroundColor: colors.accent }]}
            >
              <View style={styles.calendarChoice}>
                <AppIcon
                  name={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
                  color={customDate ? colors.onAccent : colors.textSecondary}
                  size={18}
                />
                <ThemedText
                  type="smallBold"
                  numberOfLines={1}
                  style={customDate ? { color: colors.onAccent } : { color: colors.textSecondary }}
                >
                  {customDate ? formatDateForDisplay(date).slice(0, 5) : 'Outro dia'}
                </ThemedText>
              </View>
            </Pressable>
          </View>
          <ThemedText
            themeColor={date === today ? 'textSecondary' : undefined}
            style={date !== today ? [styles.selectedDate, { color: colors.text }] : undefined}
          >
            {formatDateForDisplay(date)}
            {date !== today ? ' · Data diferente de hoje' : ''}
            {dateFromReceipt ? ' · Lida da notinha' : ''}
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
            style={[styles.repeatRow, { backgroundColor: colors.backgroundElement }]}
          >
            <View style={styles.repeatText}>
              <ThemedText type="smallBold">↻ Repetir todo mês</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {repeatMonthly
                  ? `Lança sozinho todo dia ${Number(date.slice(8, 10))}${Number(date.slice(8, 10)) > 28 ? ' (ou no último dia do mês)' : ''}.`
                  : installmentsOn
                    ? 'Desliga o parcelamento.'
                    : 'Para assinaturas e contas fixas.'}
              </ThemedText>
            </View>
            <SwitchTrack on={repeatMonthly} />
          </Pressable>

          <View style={[styles.installmentBox, { backgroundColor: colors.backgroundElement }]}>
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
                    : repeatMonthly
                      ? 'Desliga o “Repetir todo mês”.'
                      : 'Para compras no cartão em várias vezes.'}
                </ThemedText>
              </View>
              <SwitchTrack on={installmentsOn} />
            </Pressable>

            {installmentsOn ? (
              <View style={styles.installmentBody}>
                <View style={styles.stepperRow}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.stepperLabel}>
                    Parcelas
                  </ThemedText>
                  <Pressable
                    onPress={() => changeCount(installmentCount - 1)}
                    disabled={installmentCount <= MIN_INSTALLMENTS}
                    accessibilityRole="button"
                    accessibilityLabel="Menos parcelas"
                    style={[
                      styles.stepperButton,
                      { backgroundColor: colors.background },
                      installmentCount <= MIN_INSTALLMENTS && styles.disabled,
                    ]}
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
                    style={[
                      styles.stepperButton,
                      { backgroundColor: colors.background },
                      installmentCount >= MAX_INSTALLMENTS && styles.disabled,
                    ]}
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
                        style={[
                          styles.quickCount,
                          { backgroundColor: selected ? colors.accent : colors.background },
                        ]}
                      >
                        <ThemedText
                          type="smallBold"
                          style={selected ? { color: colors.onAccent } : undefined}
                        >
                          {count}x
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.stepperRow}>
                  <View style={styles.stepperLabel}>
                    <ThemedText type="small" themeColor="textSecondary">
                      Começa na parcela
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                      Já em andamento? Avance aqui.
                    </ThemedText>
                  </View>
                  <Pressable
                    onPress={() => {
                      setFirstNumber((current) => Math.max(1, current - 1));
                    }}
                    disabled={firstNumber <= 1}
                    accessibilityRole="button"
                    accessibilityLabel="Parcela inicial anterior"
                    style={[
                      styles.stepperButton,
                      { backgroundColor: colors.background },
                      firstNumber <= 1 && styles.disabled,
                    ]}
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
                    onPress={() => {
                      setFirstNumber((current) => Math.min(installmentCount, current + 1));
                    }}
                    disabled={firstNumber >= installmentCount}
                    accessibilityRole="button"
                    accessibilityLabel="Próxima parcela inicial"
                    style={[
                      styles.stepperButton,
                      { backgroundColor: colors.background },
                      firstNumber >= installmentCount && styles.disabled,
                    ]}
                  >
                    <ThemedText type="smallBold">+</ThemedText>
                  </Pressable>
                </View>

                <View
                  style={[styles.preview, { backgroundColor: colors.background }]}
                  accessibilityLiveRegion="polite"
                >
                  {preview ? (
                    <>
                      <ThemedText type="smallBold">{preview}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {remainingInstallments === 1
                          ? '1 lançamento'
                          : `${remainingInstallments} lançamentos`}
                        {' · de '}
                        {monthLabel(monthFromDate(date))}
                        {remainingInstallments > 1
                          ? ` a ${monthLabel(addMonths(monthFromDate(date), remainingInstallments - 1))}`
                          : ''}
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

          {error ? (
            <ThemedText accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
              {error}
            </ThemedText>
          ) : null}
          <Button
            onPress={() => void save()}
            disabled={saving || categories.length === 0}
            accessibilityLabel="Salvar gasto"
            variant="primary"
            large
            label={saving ? 'Salvando…' : 'Salvar'}
            style={styles.save}
          />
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
  content: {
    paddingHorizontal: ScreenPadding,
    paddingTop: Spacing.two,
    gap: Spacing.two,
    paddingBottom: 48,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { flex: 1, textAlign: 'center' },
  headerSpacer: { width: 44 },
  amountBlock: { alignItems: 'center', paddingVertical: Spacing.four - 4, gap: Spacing.one },
  fromReceipt: { borderWidth: 2, borderRadius: Radius.medium },
  amountLabel: { textAlign: 'center' },
  label: { marginTop: Spacing.three },
  valueInput: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: FontFamily.displayHeavy,
    fontSize: 52,
    minHeight: 72,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
    // O valor já é o foco da tela; na web, sem o contorno retangular do navegador.
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
  },
  suggestions: { gap: Spacing.one },
  suggestion: {
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  category: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.three - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two - 1,
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  dateOptions: {
    flexDirection: 'row',
    gap: Spacing.one,
    padding: Spacing.one,
    borderRadius: Radius.medium,
  },
  dateChoice: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.small + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarChoice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  selectedDate: { fontFamily: FontFamily.bodySemiBold },
  repeatRow: {
    minHeight: 64,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three - 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  repeatText: { flex: 1, gap: 2 },
  installmentBox: {
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three - 4,
    gap: Spacing.two,
  },
  installmentHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  installmentBody: { gap: Spacing.three, paddingBottom: Spacing.two },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepperLabel: { flex: 1 },
  hint: { fontSize: 12, lineHeight: 16 },
  stepperButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: { minWidth: 52, textAlign: 'center', fontSize: 18, fontVariant: ['tabular-nums'] },
  quickCounts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  quickCount: {
    minHeight: 44,
    minWidth: 52,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { borderRadius: Radius.small, padding: Spacing.three, gap: 2 },
  save: { marginTop: Spacing.four },
  disabled: { opacity: 0.45 },
  error: { marginTop: Spacing.two },
});

/** Valores grandes encolhem para caber na largura do celular sem cortar o "R$". */
function valueFontSize(length: number): number {
  if (length <= 11) return 52;
  if (length <= 14) return 40;
  return 30;
}

/** Texto curto do erro real, mostrado só em desenvolvimento para facilitar o diagnóstico. */
function errorDetail(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
