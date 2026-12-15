import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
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
  deleteDebt,
  getDebtPeople,
  getDebts,
  insertDebt,
  reopenDebt,
  settleDebt,
  updateDebt,
  type Debt,
} from '@/../src/db';
import { formatDateForDisplay, localDateString } from '@/../src/domain/date';
import { debtTotals, groupByPerson, type DebtKind } from '@/../src/domain/debts';
import {
  formatCents,
  formatCentsForInput,
  isPositiveCents,
  parseCents,
} from '@/../src/domain/money';
import { hideToast, showToast } from '@/../src/feedback/toast';
import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AddExpenseButton } from '@/components/ui/add-expense-button';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fieldStyles } from '@/components/ui/field-styles';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Colors,
  MaxContentWidth,
  MinTouch,
  Radius,
  ScreenPadding,
  Spacing,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { reportError } from '@/../src/feedback/error-log';

const KIND_OPTIONS: { kind: DebtKind; label: string }[] = [
  { kind: 'owed', label: 'Me devem' },
  { kind: 'owe', label: 'Eu devo' },
];

const RECEIVE_ICON = {
  ios: 'arrow.down.left',
  android: 'call_received',
  web: 'call_received',
} as const;
const PAY_ICON = { ios: 'arrow.up.right', android: 'call_made', web: 'call_made' } as const;

type Form = {
  id: number | null;
  kind: DebtKind;
  person: string;
  value: string;
  description: string;
};

const EMPTY_FORM: Form = { id: null, kind: 'owed', person: '', value: '', description: '' };

/** Ação que pode ser desfeita pela barra "Desfazer". */
type Undo = { text: string; run: () => Promise<void> };

function debtTitle(debt: Debt): string {
  return debt.description || (debt.kind === 'owed' ? 'Me deve' : 'Eu devo');
}

/** Texto do saldo com a pessoa; nunca depende só de cor. */
function personBalanceText(balance: number): string {
  if (balance > 0) return `Te deve ${formatCents(balance)}`;
  if (balance < 0) return `Você deve ${formatCents(-balance)}`;
  return 'Tudo quitado';
}

export default function PendingScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const valueRef = useRef<ElementRef<typeof TextInput>>(null);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const [error, setError] = useState('');
  const undoToast = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, names] = await Promise.all([getDebts(db), getDebtPeople(db)]);
      setDebts(list);
      setPeople(names);
    } catch (cause) {
      reportError('Pendências: carregar', cause);
      setError('Não foi possível carregar as pendências. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // O "Desfazer" é desta tela: ao sair dela, o aviso vai junto.
  useEffect(
    () => () => {
      if (undoToast.current !== null) hideToast(undoToast.current);
    },
    [],
  );

  function offerUndo(next: Undo) {
    undoToast.current = showToast({
      message: next.text,
      duration: 6000,
      action: {
        label: 'Desfazer',
        onPress: () => void act(next.run, 'Não foi possível desfazer.'),
      },
    });
  }

  async function act(task: () => Promise<void>, failure: string, success?: string) {
    setBusy(true);
    setError('');
    try {
      await task();
      if (success) showToast({ message: success });
      await load();
    } catch (cause) {
      reportError('Pendências: salvar', cause);
      showToast({ type: 'error', message: failure });
    } finally {
      setBusy(false);
    }
  }

  function openNew() {
    setForm({ ...EMPTY_FORM });
    setError('');
  }

  function openEdit(debt: Debt) {
    setForm({
      id: debt.id,
      kind: debt.kind,
      person: debt.person,
      value: formatCentsForInput(debt.amountCents),
      description: debt.description ?? '',
    });
    setError('');
  }

  async function save() {
    if (!form) return;
    const cents = parseCents(form.value);
    if (!form.person.trim()) {
      setError('Informe a pessoa.');
      return;
    }
    if (!isPositiveCents(cents)) {
      setError('Informe um valor maior que zero.');
      return;
    }
    const current = form.id ? debts.find((debt) => debt.id === form.id) : undefined;
    const input = {
      kind: form.kind,
      person: form.person,
      description: form.description,
      amountCents: cents,
      date: current?.date ?? localDateString(),
    };
    await act(
      async () => {
        if (form.id) await updateDebt(db, form.id, input);
        else await insertDebt(db, input);
        setForm(null);
      },
      'Não foi possível salvar. Tente novamente.',
      form.id ? 'Pendência atualizada' : 'Pendência salva',
    );
  }

  function settle(debt: Debt) {
    void act(async () => {
      await settleDebt(db, debt.id, localDateString());
      offerUndo({
        text: `${debtTitle(debt)} (${debt.person}) quitado.`,
        run: () => reopenDebt(db, debt.id),
      });
    }, 'Não foi possível marcar como quitado.');
  }

  function reopen(debt: Debt) {
    void act(() => reopenDebt(db, debt.id), 'Não foi possível reabrir.', 'Pendência reaberta');
  }

  function remove(debt: Debt) {
    void act(async () => {
      await deleteDebt(db, debt.id);
      if (form?.id === debt.id) setForm(null);
      offerUndo({
        text: `${debtTitle(debt)} (${debt.person}) excluído.`,
        run: async () => {
          const id = await insertDebt(db, debt);
          if (debt.settledAt) await settleDebt(db, id, debt.settledAt);
        },
      });
    }, 'Não foi possível excluir.');
  }

  const totals = debtTotals(debts);
  const open = debts.filter((debt) => !debt.settledAt);
  const settled = debts.filter((debt) => debt.settledAt);
  const groups = groupByPerson(open);
  const personQuery = form?.person.trim().toLocaleLowerCase('pt-BR') ?? '';
  const personChoices = people
    .filter((name) => name.toLocaleLowerCase('pt-BR') !== personQuery)
    .filter((name) => !personQuery || name.toLocaleLowerCase('pt-BR').includes(personQuery))
    .slice(0, 6);

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator
          accessibilityLabel="Carregando pendências"
          color={colors.text}
          style={styles.loader}
        />
      </ThemedView>
    );
  }

  function renderForm(current: Form) {
    return (
      <Card style={styles.form}>
        <ThemedText type="subtitle">
          {current.id ? 'Editar pendência' : 'Nova pendência'}
        </ThemedText>
        <View
          style={[styles.segment, { backgroundColor: colors.background }]}
          accessibilityRole="radiogroup"
        >
          {KIND_OPTIONS.map((option) => {
            const selected = current.kind === option.kind;
            return (
              <Pressable
                key={option.kind}
                onPress={() => setForm({ ...current, kind: option.kind })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={option.label}
                style={[styles.segmentOption, selected && { backgroundColor: colors.accent }]}
              >
                <AppIcon
                  name={option.kind === 'owed' ? RECEIVE_ICON : PAY_ICON}
                  color={selected ? colors.onAccent : colors.textSecondary}
                  size={16}
                />
                <ThemedText
                  type={selected ? 'smallBold' : 'small'}
                  style={{ color: selected ? colors.onAccent : colors.textSecondary }}
                >
                  {option.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
          {current.kind === 'owed' ? 'Quem te deve' : 'A quem você deve'}
        </ThemedText>
        <TextInput
          value={current.person}
          onChangeText={(person) => {
            setForm({ ...current, person });
            setError('');
          }}
          placeholder="Nome da pessoa"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Pessoa"
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => valueRef.current?.focus()}
          style={[fieldStyles.input, { backgroundColor: colors.background, color: colors.text }]}
        />
        {personChoices.length > 0 ? (
          <View style={styles.chips}>
            {personChoices.map((name) => (
              <Pressable
                key={name}
                onPress={() => {
                  setForm({ ...current, person: name });
                  setError('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Usar ${name}`}
                style={({ pressed }) => [
                  styles.chip,
                  { backgroundColor: colors.background },
                  pressed && styles.pressed,
                ]}
              >
                <ThemedText type="small">{name}</ThemedText>
              </Pressable>
            ))}
          </View>
        ) : null}

        <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
          Valor
        </ThemedText>
        <MoneyInput
          ref={valueRef}
          value={current.value}
          onChangeText={(value) => {
            setForm({ ...current, value });
            setError('');
          }}
          accessibilityLabel="Valor da pendência"
          style={[fieldStyles.input, { backgroundColor: colors.background, color: colors.text }]}
        />

        <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
          Descrição (opcional)
        </ThemedText>
        <TextInput
          value={current.description}
          onChangeText={(description) => setForm({ ...current, description })}
          placeholder="Ex.: Jantar, ingresso do show"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Descrição da pendência"
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          style={[fieldStyles.input, { backgroundColor: colors.background, color: colors.text }]}
        />

        <View style={styles.formActions}>
          <Button
            variant="ghost"
            label="Cancelar"
            onPress={() => {
              setForm(null);
              setError('');
            }}
          />
          <Button
            variant="primary"
            label={current.id ? 'Salvar alterações' : 'Salvar'}
            accessibilityLabel={current.id ? 'Salvar alterações da pendência' : 'Salvar pendência'}
            onPress={() => void save()}
            loading={busy}
            style={styles.saveButton}
          />
        </View>
      </Card>
    );
  }

  function renderDebt(debt: Debt, isLast: boolean) {
    const owed = debt.kind === 'owed';
    const name = debtTitle(debt);
    return (
      <View
        key={debt.id}
        style={[
          styles.item,
          !isLast && {
            borderBottomColor: colors.border,
            borderBottomWidth: StyleSheet.hairlineWidth,
          },
        ]}
      >
        <View style={styles.itemRow}>
          <View
            style={[
              styles.kindBubble,
              { backgroundColor: owed ? colors.dataSoft : colors.background },
            ]}
          >
            <AppIcon
              name={owed ? RECEIVE_ICON : PAY_ICON}
              color={owed ? colors.data : colors.textSecondary}
              size={18}
            />
          </View>
          <View style={styles.itemText}>
            <ThemedText type="smallBold" numberOfLines={1}>
              {name}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {owed ? 'Me deve' : 'Eu devo'} ·{' '}
              {debt.settledAt
                ? `quitado em ${formatDateForDisplay(debt.settledAt)}`
                : `desde ${formatDateForDisplay(debt.date)}`}
            </ThemedText>
          </View>
          <ThemedText type="defaultSemiBold" style={styles.amount}>
            {formatCents(debt.amountCents)}
          </ThemedText>
        </View>
        <View style={styles.itemActions}>
          {debt.settledAt ? (
            <Button
              label="Reabrir"
              icon={{ ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' }}
              accessibilityLabel={`Reabrir ${name} de ${debt.person}`}
              onPress={() => reopen(debt)}
              disabled={busy}
              style={[styles.smallButton, { backgroundColor: colors.background }]}
            />
          ) : (
            <Button
              label="Quitar"
              icon={{ ios: 'checkmark', android: 'check', web: 'check' }}
              accessibilityLabel={`Marcar ${name} de ${debt.person} como quitado`}
              onPress={() => settle(debt)}
              disabled={busy}
              style={[styles.smallButton, { backgroundColor: colors.background }]}
            />
          )}
          <View style={styles.flex} />
          {!debt.settledAt ? (
            <IconButton
              icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
              accessibilityLabel={`Editar ${name} de ${debt.person}`}
              onPress={() => openEdit(debt)}
              style={{ backgroundColor: colors.background }}
            />
          ) : null}
          <IconButton
            icon={{ ios: 'trash', android: 'delete', web: 'delete' }}
            accessibilityLabel={`Excluir ${name} de ${debt.person}`}
            color={colors.danger}
            onPress={() => remove(debt)}
            disabled={busy}
            style={{ backgroundColor: colors.background }}
          />
        </View>
      </View>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="title">Pendências</ThemedText>

            <View style={[styles.hero, { backgroundColor: colors.accent }]}>
              <ThemedText type="smallBold" style={styles.onAccentMuted}>
                {totals.balanceCents >= 0 ? 'Saldo a receber' : 'Saldo a pagar'}
              </ThemedText>
              <ThemedText
                type="display"
                adjustsFontSizeToFit
                numberOfLines={1}
                style={styles.onAccent}
                accessibilityLabel={`${totals.balanceCents >= 0 ? 'Saldo a receber' : 'Saldo a pagar'} ${formatCents(Math.abs(totals.balanceCents))}`}
              >
                {formatCents(Math.abs(totals.balanceCents))}
              </ThemedText>
              <View style={styles.heroStats}>
                <View style={styles.heroStat}>
                  <ThemedText type="caption" style={styles.onAccentMuted}>
                    Me devem
                  </ThemedText>
                  <ThemedText
                    type="defaultSemiBold"
                    style={styles.onAccent}
                    accessibilityLabel={`Total que me devem ${formatCents(totals.owedCents)}`}
                  >
                    {formatCents(totals.owedCents)}
                  </ThemedText>
                </View>
                <View style={styles.heroStat}>
                  <ThemedText type="caption" style={styles.onAccentMuted}>
                    Eu devo
                  </ThemedText>
                  <ThemedText
                    type="defaultSemiBold"
                    style={styles.onAccent}
                    accessibilityLabel={`Total que eu devo ${formatCents(totals.oweCents)}`}
                  >
                    {formatCents(totals.oweCents)}
                  </ThemedText>
                </View>
                <View style={[styles.heroStat, styles.alignEnd]}>
                  <ThemedText type="caption" style={styles.onAccentMuted}>
                    Em aberto
                  </ThemedText>
                  <ThemedText type="defaultSemiBold" style={styles.onAccent}>
                    {totals.openCount}
                  </ThemedText>
                </View>
              </View>
            </View>

            {form ? (
              renderForm(form)
            ) : (
              <Button
                variant="primary"
                large
                icon={{ ios: 'plus', android: 'add', web: 'add' }}
                label="Nova pendência"
                onPress={openNew}
              />
            )}

            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
            ) : null}

            {debts.length === 0 && !form ? (
              <Card style={styles.empty}>
                <View style={[styles.badge, { backgroundColor: colors.dataSoft }]}>
                  <AppIcon
                    name={{ ios: 'person.2', android: 'group', web: 'group' }}
                    color={colors.data}
                    size={26}
                  />
                </View>
                <ThemedText type="defaultSemiBold">Nada pendente</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  Anote quem te deve e a quem você deve. Esses valores não entram nos gastos do mês.
                </ThemedText>
              </Card>
            ) : null}

            {groups.length > 0 ? (
              <View style={styles.section}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                  EM ABERTO
                </ThemedText>
                {groups.map((group) => (
                  <Card key={group.person} style={styles.group}>
                    <View style={styles.groupHeader}>
                      <View style={[styles.avatar, { backgroundColor: colors.background }]}>
                        <ThemedText type="defaultSemiBold">
                          {group.person.charAt(0).toLocaleUpperCase('pt-BR')}
                        </ThemedText>
                      </View>
                      <View style={styles.itemText}>
                        <ThemedText type="defaultSemiBold" numberOfLines={1}>
                          {group.person}
                        </ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {personBalanceText(group.balanceCents)}
                        </ThemedText>
                      </View>
                    </View>
                    {group.items.map((debt, index) =>
                      renderDebt(debt, index === group.items.length - 1),
                    )}
                  </Card>
                ))}
              </View>
            ) : null}

            {settled.length > 0 ? (
              <View style={styles.section}>
                <Pressable
                  onPress={() => setShowSettled((value) => !value)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSettled }}
                  accessibilityLabel={
                    showSettled ? 'Ocultar quitados' : `Ver quitados (${settled.length})`
                  }
                  style={styles.sectionToggle}
                >
                  <ThemedText
                    type="smallBold"
                    themeColor="textSecondary"
                    style={styles.sectionTitle}
                  >
                    QUITADOS ({settled.length})
                  </ThemedText>
                  <AppIcon
                    name={
                      showSettled
                        ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
                        : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }
                    }
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
                {showSettled ? (
                  <Card style={[styles.group, styles.settled]}>
                    {settled.map((debt, index) => (
                      <View key={debt.id}>
                        <ThemedText type="caption" themeColor="textSecondary">
                          {debt.person}
                        </ThemedText>
                        {renderDebt(debt, index === settled.length - 1)}
                      </View>
                    ))}
                  </Card>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>

        <AddExpenseButton />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  loader: { flex: 1 },
  content: {
    padding: ScreenPadding,
    paddingTop: Spacing.three,
    paddingBottom: 112,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  hero: { borderRadius: Radius.hero, padding: Spacing.four - 2, gap: Spacing.two },
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  heroStats: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  heroStat: { flex: 1 },
  alignEnd: { alignItems: 'flex-end' },
  form: { gap: Spacing.two },
  segment: {
    flexDirection: 'row',
    borderRadius: Radius.pill,
    padding: Spacing.one,
    marginTop: Spacing.one,
  },
  segmentOption: {
    flex: 1,
    minHeight: MinTouch,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one + 2,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: MinTouch,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  saveButton: { minWidth: 140 },
  empty: { alignItems: 'center', gap: Spacing.two, padding: Spacing.four },
  badge: {
    width: 56,
    height: 56,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  center: { textAlign: 'center', maxWidth: 300 },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8 },
  sectionToggle: {
    minHeight: MinTouch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  group: { gap: Spacing.one },
  settled: { opacity: 0.85 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingBottom: Spacing.one,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  item: { paddingVertical: Spacing.two, gap: Spacing.two },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  kindBubble: {
    width: 36,
    height: 36,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: { flex: 1, gap: 2 },
  amount: { fontVariant: ['tabular-nums'] },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: 36 + Spacing.three,
  },
  smallButton: { paddingHorizontal: Spacing.three },
});
