import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getExpenseImportContext,
  getMovementImportContext,
  importExpenses,
  importMovements,
  rowsToImport,
  type ExpenseImportContext,
  type MovementImportContext,
} from '@/db';
import { formatDateForDisplay, localDateString } from '@/domain/date';
import {
  previewExpenses,
  previewMovements,
  type ExpensePreview,
  type ExpenseRow,
  type ImportPreview,
  type MovementRow,
} from '@/domain/import';
import type { MovementKind } from '@/domain/investments';
import { monthTitle, shiftMonthString } from '@/domain/month';
import { formatCents } from '@/domain/money';
import { pickTextFile } from '@/files/data-files';
import { AppIcon } from '@/components/app-icon';
import { BackButton } from '@/components/back-button';
import { showToast } from '@/feedback/toast';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fieldStyles } from '@/components/ui/field-styles';
import { SwitchTrack } from '@/components/ui/switch-track';
import {
  Colors,
  FontFamily,
  MaxContentWidth,
  MinTouch,
  Radius,
  ScreenPadding,
  Spacing,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { reportError } from '@/feedback/error-log';

type Kind = 'gastos' | 'movimentos';
/** Movimentos: colunas Valor + Mês da aba Poupança, ou CSV completo. */
type MovementMode = 'colunas' | 'csv';
type AnyRow = ExpenseRow | MovementRow;
type Preview = ExpensePreview | ImportPreview<MovementRow>;

function isExpensePreview(preview: Preview): preview is ExpensePreview {
  return 'plan' in preview;
}

const ROW_LIMIT = 30;

const KIND_OPTIONS: { kind: MovementKind; label: string }[] = [
  { kind: 'deposit', label: 'Aportes' },
  { kind: 'withdrawal', label: 'Retiradas' },
];

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function rowTitle(row: AnyRow): string {
  if ('categoryName' in row) return row.description || row.categoryName;
  return `${row.kind === 'deposit' ? 'Aporte' : 'Retirada'} · ${row.investmentName}`;
}

function rowSubtitle(row: AnyRow): string {
  const parts = [row.date ? formatDateForDisplay(row.date) : 'sem data'];
  if ('categoryName' in row && row.description) parts.push(row.categoryName);
  if (row.dateFromMonth) parts.push('sem data na planilha');
  return parts.join(' · ');
}

export default function ImportScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const params = useLocalSearchParams<{ tipo?: string }>();
  const kind: Kind = params.tipo === 'movimentos' ? 'movimentos' : 'gastos';

  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [expenseContext, setExpenseContext] = useState<ExpenseImportContext | null>(null);
  const [movementContext, setMovementContext] = useState<MovementImportContext | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [includePlan, setIncludePlan] = useState(true);
  const [mode, setMode] = useState<MovementMode>('colunas');
  const [investmentName, setInvestmentName] = useState('');
  const [movementKind, setMovementKind] = useState<MovementKind>('deposit');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      if (kind === 'gastos') setExpenseContext(await getExpenseImportContext(db));
      else setMovementContext(await getMovementImportContext(db));
    } catch (cause) {
      reportError('Importar: ler dados atuais', cause);
      setError('Não foi possível ler os dados atuais. Tente novamente.');
    }
  }, [db, kind]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const compute = useCallback(
    (fallbackMonth: string | null): Preview | null => {
      if (!text.trim()) return null;
      if (kind === 'gastos') {
        if (!expenseContext) return null;
        return previewExpenses(text, { ...expenseContext, fallbackMonth });
      }
      if (!movementContext) return null;
      if (mode === 'colunas' && !investmentName.trim()) return null;
      return previewMovements(text, {
        ...movementContext,
        fallbackMonth,
        target:
          mode === 'colunas' ? { investmentName: investmentName.trim(), kind: movementKind } : null,
      });
    },
    [text, kind, expenseContext, movementContext, mode, investmentName, movementKind],
  );

  // Primeiro sem mês, para saber se ele é necessário e qual sugerir (o mês
  // das linhas com data, ou o atual); a pessoa pode trocar nas setas.
  const base = useMemo(() => compute(null), [compute]);
  const basePlan = base && isExpensePreview(base) ? base.plan : null;
  const needsMonth = !!base && (base.missingDates > 0 || !!basePlan);
  const effectiveMonth = needsMonth
    ? (month ?? base?.suggestedMonth ?? localDateString().slice(0, 7))
    : null;
  const preview = useMemo(
    () => (base && base.missingDates > 0 && effectiveMonth ? compute(effectiveMonth) : base),
    [base, compute, effectiveMonth],
  );
  const plan = preview && isExpensePreview(preview) ? preview.plan : null;

  const rows: AnyRow[] = preview?.rows ?? [];
  const selected = rowsToImport(rows, includeDuplicates);
  const selectedTotal = selected.reduce((total, row) => total + row.valueCents, 0);
  const usePlan = kind === 'gastos' && !!plan && includePlan;
  const canImport = !busy && (selected.length > 0 || usePlan);
  const noun = kind === 'gastos' ? ['gasto', 'gastos'] : ['movimento', 'movimentos'];
  const importLabel =
    selected.length > 0
      ? `Importar ${plural(selected.length, noun[0], noun[1])}`
      : usePlan
        ? 'Importar renda e planejado'
        : 'Nada novo para importar';

  async function chooseFile() {
    setError('');
    try {
      const file = await pickTextFile('csv');
      if (!file) return;
      setText(file.text);
      setFileName(file.name);
      setMonth(null);
    } catch (cause) {
      reportError('Importar: ler arquivo', cause);
      setError('Não foi possível ler o arquivo. Tente exportar a aba de novo como CSV.');
    }
  }

  function changeText(value: string) {
    setText(value);
    setFileName(null);
    setMonth(null);
    setShowAll(false);
  }

  async function runImport() {
    if (!preview || !canImport) return;
    setBusy(true);
    setError('');
    try {
      if (isExpensePreview(preview)) {
        const result = await importExpenses(db, rowsToImport(preview.rows, includeDuplicates), {
          plan: usePlan ? plan : null,
          planMonth: usePlan ? effectiveMonth : null,
        });
        const parts = [`${plural(result.imported, 'gasto importado', 'gastos importados')}`];
        if (result.planMonth)
          parts.push(`renda e planejado de ${monthTitle(result.planMonth)} atualizados`);
        if (result.createdCategories > 0)
          parts.push(plural(result.createdCategories, 'categoria criada', 'categorias criadas'));
        showToast({ message: 'Importação concluída', detail: `${parts.join(', ')}.` });
      } else {
        const result = await importMovements(db, rowsToImport(preview.rows, includeDuplicates));
        const parts = [
          `${plural(result.imported, 'movimento importado', 'movimentos importados')}`,
        ];
        if (result.createdInvestments > 0)
          parts.push(
            plural(result.createdInvestments, 'investimento criado', 'investimentos criados'),
          );
        showToast({ message: 'Importação concluída', detail: `${parts.join(', ')}.` });
      }
      setText('');
      setFileName(null);
      setMonth(null);
      setIncludeDuplicates(false);
      await load();
    } catch (caught) {
      reportError('Importar: gravar', caught);
      setError(
        caught instanceof Error && caught.message.startsWith('A linha')
          ? caught.message
          : 'Não foi possível importar. Nada foi gravado; tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  function renderRow(row: AnyRow, index: number) {
    const isError = row.status === 'error';
    const isDuplicate = row.status === 'duplicate';
    return (
      <View
        key={`${row.line}-${row.status}`}
        style={[styles.row, index === 0 ? styles.firstRow : { borderTopColor: colors.border }]}
      >
        <View
          style={[
            styles.rowBadge,
            {
              backgroundColor: isError
                ? colors.dangerSoft
                : isDuplicate
                  ? colors.backgroundSelected
                  : colors.dataSoft,
            },
          ]}
        >
          <AppIcon
            name={
              isError
                ? { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }
                : isDuplicate
                  ? { ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }
                  : { ios: 'plus', android: 'add', web: 'add' }
            }
            color={isError ? colors.danger : isDuplicate ? colors.textSecondary : colors.data}
            size={16}
          />
        </View>
        <View style={styles.rowText}>
          <ThemedText type="smallBold" numberOfLines={1}>
            {rowTitle(row)}
          </ThemedText>
          {isError ? (
            <ThemedText type="small" style={{ color: colors.danger }}>
              Linha {row.line}: {row.errors.join(' · ')}
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {isDuplicate ? 'Já existe · ' : ''}
              {rowSubtitle(row)}
            </ThemedText>
          )}
        </View>
        {row.valueCents > 0 ? (
          <ThemedText
            type="smallBold"
            style={[styles.rowValue, isDuplicate && { color: colors.textSecondary }]}
          >
            {formatCents(row.valueCents)}
          </ThemedText>
        ) : null}
      </View>
    );
  }

  function renderGroup(title: string, rows: AnyRow[], limit: number | null) {
    if (rows.length === 0) return null;
    const visible = limit === null ? rows : rows.slice(0, limit);
    return (
      <View style={styles.section}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
          {title} ({rows.length})
        </ThemedText>
        <Card style={styles.list}>
          {visible.map(renderRow)}
          {visible.length < rows.length ? (
            <Pressable
              onPress={() => setShowAll(true)}
              accessibilityRole="button"
              accessibilityLabel={`Mostrar todas as ${rows.length} linhas`}
              style={[styles.more, { borderTopColor: colors.border }]}
            >
              <ThemedText type="smallBold" style={{ color: colors.data }}>
                Mostrar todas ({rows.length})
              </ThemedText>
            </Pressable>
          ) : null}
        </Card>
      </View>
    );
  }

  function renderToggle(label: string, detail: string, on: boolean, onPress: () => void) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={label}
        style={styles.toggle}
      >
        <View style={styles.toggleText}>
          <ThemedText type="smallBold">{label}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {detail}
          </ThemedText>
        </View>
        <SwitchTrack on={on} />
      </Pressable>
    );
  }

  const errors = rows.filter((row) => row.status === 'error');
  const fresh = rows.filter((row) => row.status === 'new');
  const duplicates = rows.filter((row) => row.status === 'duplicate');
  const limit = showAll ? null : ROW_LIMIT;
  const investments = movementContext?.investments ?? [];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackButton />
          <View style={styles.titleBlock}>
            <ThemedText type="title">
              {kind === 'gastos' ? 'Importar gastos' : 'Importar aportes e retiradas'}
            </ThemedText>
            <ThemedText themeColor="textSecondary">
              {kind === 'gastos'
                ? 'No Google Sheets, abra a aba do mês, selecione tudo (Ctrl+A), copie e cole aqui. Também vale um CSV com data;valor;descricao;categoria.'
                : mode === 'colunas'
                  ? 'Na aba Poupança, copie as colunas Valor e Mês de um investimento e cole aqui. Escolha antes de qual investimento elas são.'
                  : 'Cole ou escolha um CSV com investimento;tipo;valor;data.'}
            </ThemedText>
          </View>

          {kind === 'movimentos' ? (
            <Card style={styles.form}>
              <View
                style={[styles.segment, { backgroundColor: colors.background }]}
                accessibilityRole="radiogroup"
              >
                {(
                  [
                    ['colunas', 'Colunas da aba'],
                    ['csv', 'CSV completo'],
                  ] as const
                ).map(([value, label]) => {
                  const on = mode === value;
                  return (
                    <Pressable
                      key={value}
                      onPress={() => setMode(value)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={label}
                      style={[styles.segmentOption, on && { backgroundColor: colors.accent }]}
                    >
                      <ThemedText
                        type={on ? 'smallBold' : 'small'}
                        style={{ color: on ? colors.onAccent : colors.textSecondary }}
                      >
                        {label}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
              {mode === 'colunas' ? (
                <>
                  <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
                    Investimento
                  </ThemedText>
                  <TextInput
                    value={investmentName}
                    onChangeText={setInvestmentName}
                    placeholder="Ex.: Poupança Nubank"
                    placeholderTextColor={colors.textSecondary}
                    accessibilityLabel="Nome do investimento"
                    style={[
                      fieldStyles.input,
                      { backgroundColor: colors.background, color: colors.text },
                    ]}
                  />
                  {investments.length > 0 ? (
                    <View style={styles.chips}>
                      {investments.map((name) => {
                        const on = name === investmentName.trim();
                        return (
                          <Pressable
                            key={name}
                            onPress={() => setInvestmentName(name)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: on }}
                            accessibilityLabel={`Usar ${name}`}
                            style={[
                              styles.chip,
                              { backgroundColor: on ? colors.accent : colors.background },
                            ]}
                          >
                            <ThemedText
                              type="small"
                              style={{ color: on ? colors.onAccent : colors.text }}
                            >
                              {name}
                            </ThemedText>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                  <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
                    As linhas são
                  </ThemedText>
                  <View
                    style={[styles.segment, { backgroundColor: colors.background }]}
                    accessibilityRole="radiogroup"
                  >
                    {KIND_OPTIONS.map((option) => {
                      const on = movementKind === option.kind;
                      return (
                        <Pressable
                          key={option.kind}
                          onPress={() => setMovementKind(option.kind)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={option.label}
                          style={[styles.segmentOption, on && { backgroundColor: colors.accent }]}
                        >
                          <ThemedText
                            type={on ? 'smallBold' : 'small'}
                            style={{ color: on ? colors.onAccent : colors.textSecondary }}
                          >
                            {option.label}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </Card>
          ) : null}

          <Card style={styles.form}>
            <TextInput
              value={text}
              onChangeText={changeText}
              multiline
              placeholder={
                kind === 'gastos'
                  ? 'Cole aqui a aba do mês ou as linhas do CSV'
                  : mode === 'colunas'
                    ? 'Cole aqui as colunas Valor e Mês'
                    : 'Cole aqui as linhas do CSV'
              }
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Texto da planilha"
              autoCorrect={false}
              autoCapitalize="none"
              textAlignVertical="top"
              style={[
                fieldStyles.input,
                styles.paste,
                { backgroundColor: colors.background, color: colors.text },
              ]}
            />
            <View style={styles.formActions}>
              <Button
                label="Escolher arquivo CSV"
                icon={{ ios: 'doc', android: 'upload_file', web: 'upload_file' }}
                onPress={() => void chooseFile()}
                style={styles.flex}
              />
              {text ? (
                <Button
                  label="Limpar"
                  variant="ghost"
                  onPress={() => changeText('')}
                  accessibilityLabel="Limpar texto"
                />
              ) : null}
            </View>
            {fileName ? (
              <ThemedText type="small" themeColor="textSecondary">
                Arquivo: {fileName}
              </ThemedText>
            ) : null}
          </Card>

          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : null}

          {kind === 'movimentos' && mode === 'colunas' && text.trim() && !investmentName.trim() ? (
            <ThemedText style={{ color: colors.danger }}>
              Escolha de qual investimento são essas linhas.
            </ThemedText>
          ) : null}

          {preview ? (
            <>
              <View style={[styles.hero, { backgroundColor: colors.accent }]}>
                <ThemedText type="small" style={styles.onAccentMuted}>
                  Vai ser importado
                </ThemedText>
                <ThemedText
                  style={[styles.heroValue, styles.onAccent]}
                  accessibilityLabel={`${plural(selected.length, noun[0], noun[1])}, ${formatCents(selectedTotal)}`}
                >
                  {formatCents(selectedTotal)}
                </ThemedText>
                <ThemedText type="smallBold" style={styles.onAccent}>
                  {plural(selected.length, noun[0], noun[1])}
                </ThemedText>
                <View style={styles.heroStats}>
                  <ThemedText type="small" style={styles.onAccentMuted}>
                    {plural(preview.counts.duplicate, 'duplicado', 'duplicados')}
                    {preview.counts.duplicate > 0 && !includeDuplicates ? ' (fora)' : ''}
                  </ThemedText>
                  <ThemedText type="small" style={styles.onAccentMuted}>
                    ·
                  </ThemedText>
                  <ThemedText type="small" style={styles.onAccentMuted}>
                    {plural(preview.counts.error, 'linha com erro', 'linhas com erro')}
                  </ThemedText>
                </View>
              </View>

              {needsMonth && effectiveMonth ? (
                <Card style={styles.form}>
                  <ThemedText type="smallBold">
                    {kind === 'gastos' && plan ? 'Mês da aba' : 'Mês das linhas sem data'}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {preview.missingDates > 0
                      ? `${plural(preview.missingDates, 'linha não tem', 'linhas não têm')} data e ${preview.missingDates === 1 ? 'vai' : 'vão'} para o dia 1 deste mês.`
                      : 'A renda e o planejado vão para este mês.'}
                  </ThemedText>
                  <View style={styles.monthRow}>
                    <IconButton
                      icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
                      accessibilityLabel="Mês anterior"
                      onPress={() => setMonth(shiftMonthString(effectiveMonth, -1))}
                      style={{ backgroundColor: colors.background }}
                    />
                    <ThemedText
                      type="subtitle"
                      style={styles.monthName}
                      accessibilityLabel={`Mês escolhido: ${monthTitle(effectiveMonth)}`}
                    >
                      {monthTitle(effectiveMonth)}
                    </ThemedText>
                    <IconButton
                      icon={{
                        ios: 'chevron.right',
                        android: 'chevron_right',
                        web: 'chevron_right',
                      }}
                      accessibilityLabel="Próximo mês"
                      onPress={() => setMonth(shiftMonthString(effectiveMonth, 1))}
                      style={{ backgroundColor: colors.background }}
                    />
                  </View>
                </Card>
              ) : null}

              {preview.months.length > 0 ? (
                <View style={styles.section}>
                  <ThemedText
                    type="smallBold"
                    themeColor="textSecondary"
                    style={styles.sectionTitle}
                  >
                    CONFIRA COM A PLANILHA
                  </ThemedText>
                  <Card style={styles.list}>
                    {preview.months.map((item, index) => (
                      <View
                        key={item.month}
                        style={[
                          styles.row,
                          index > 0 && { borderTopColor: colors.border },
                          index === 0 && styles.firstRow,
                        ]}
                      >
                        <View style={styles.rowText}>
                          <ThemedText type="smallBold">{monthTitle(item.month)}</ThemedText>
                          <ThemedText type="small" themeColor="textSecondary">
                            {plural(item.count, noun[0] + ' novo', noun[1] + ' novos')}
                          </ThemedText>
                        </View>
                        <ThemedText type="smallBold" style={styles.rowValue}>
                          {formatCents(item.totalCents)}
                        </ThemedText>
                      </View>
                    ))}
                  </Card>
                </View>
              ) : null}

              {plan ||
              preview.counts.duplicate > 0 ||
              preview.toCreate.length > 0 ||
              errors.length > 0 ? (
                <Card style={styles.options}>
                  {plan
                    ? renderToggle(
                        'Importar renda e planejado',
                        [
                          plan.incomeCents !== null
                            ? `Renda ${formatCents(plan.incomeCents)}`
                            : null,
                          plan.budgets.length > 0
                            ? `planejado de ${plural(plan.budgets.length, 'categoria', 'categorias')} (${formatCents(plan.budgets.reduce((sum, item) => sum + item.plannedCents, 0))})`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' e '),
                        includePlan,
                        () => setIncludePlan((value) => !value),
                      )
                    : null}
                  {preview.counts.duplicate > 0
                    ? renderToggle(
                        'Importar duplicados também',
                        `${plural(preview.counts.duplicate, 'linha igual', 'linhas iguais')} a ${preview.counts.duplicate === 1 ? 'um lançamento que já existe' : 'lançamentos que já existem'} (mesma data, valor, ${kind === 'gastos' ? 'categoria e descrição' : 'investimento e tipo'}).`,
                        includeDuplicates,
                        () => setIncludeDuplicates((value) => !value),
                      )
                    : null}
                  {preview.toCreate.length > 0 ? (
                    <View style={styles.toggle}>
                      <AppIcon
                        name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                        color={colors.data}
                        size={18}
                      />
                      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                        {kind === 'gastos' ? 'Categorias novas' : 'Investimentos novos'}:{' '}
                        {preview.toCreate.join(', ')}
                      </ThemedText>
                    </View>
                  ) : null}
                  {errors.length > 0 ? (
                    <View style={styles.toggle}>
                      <AppIcon
                        name={{
                          ios: 'exclamationmark.triangle',
                          android: 'warning',
                          web: 'warning',
                        }}
                        color={colors.danger}
                        size={18}
                      />
                      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                        Linhas com erro não são importadas. Corrija na planilha e cole de novo, ou
                        importe sem elas.
                      </ThemedText>
                    </View>
                  ) : null}
                </Card>
              ) : null}

              <Button
                large
                variant="primary"
                label={importLabel}
                onPress={() => void runImport()}
                disabled={!canImport}
                loading={busy}
                accessibilityLabel={importLabel}
              />

              {renderGroup('COM ERRO', errors, null)}
              {renderGroup('NOVOS', fresh, limit)}
              {renderGroup('JÁ EXISTEM', duplicates, limit)}
            </>
          ) : null}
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
    paddingBottom: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
  },
  titleBlock: { gap: Spacing.one, marginTop: Spacing.two },
  flex: { flex: 1 },
  form: { gap: Spacing.two },
  paste: { minHeight: 132, paddingTop: Spacing.three, paddingBottom: Spacing.three, fontSize: 14 },
  formActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  segment: { flexDirection: 'row', borderRadius: Radius.pill, padding: Spacing.one },
  segmentOption: {
    flex: 1,
    minHeight: MinTouch,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: MinTouch,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    justifyContent: 'center',
  },
  hero: { borderRadius: Radius.hero, padding: Spacing.four, gap: Spacing.one },
  heroValue: {
    fontFamily: FontFamily.displayHeavy,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  heroStats: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, marginTop: Spacing.one },
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  monthName: { flex: 1, textAlign: 'center' },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8, marginTop: Spacing.one },
  list: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.three },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'transparent',
  },
  firstRow: { borderTopWidth: 0 },
  rowBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowValue: { fontVariant: ['tabular-nums'] },
  more: {
    minHeight: MinTouch,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  options: { gap: Spacing.two },
  toggle: { minHeight: MinTouch, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  toggleText: { flex: 1, gap: 2 },
});
