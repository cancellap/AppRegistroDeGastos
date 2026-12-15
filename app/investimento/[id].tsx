import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  archiveInvestment,
  deleteMovement,
  deleteValuation,
  getInvestment,
  insertMovement,
  insertValuation,
  renameInvestment,
  restoreInvestment,
  updateMovement,
  type InvestmentDetail,
  type InvestmentMovement,
  type InvestmentValuation,
} from '@/../src/db';
import { formatDateForDisplay, localDateString } from '@/../src/domain/date';
import { formatSignedCents, type MovementKind } from '@/../src/domain/investments';
import {
  formatCents,
  formatCentsForInput,
  isPositiveCents,
  parseCents,
} from '@/../src/domain/money';
import { hideToast, showToast } from '@/../src/feedback/toast';
import { AppIcon } from '@/components/app-icon';
import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateChips } from '@/components/ui/date-chips';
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

const KIND_OPTIONS: { kind: MovementKind; label: string }[] = [
  { kind: 'deposit', label: 'Aporte' },
  { kind: 'withdrawal', label: 'Retirada' },
];

const DEPOSIT_ICON = { ios: 'arrow.down.to.line', android: 'south', web: 'south' } as const;
const WITHDRAW_ICON = { ios: 'arrow.up.right', android: 'north_east', web: 'north_east' } as const;
const WARNING_ICON = {
  ios: 'exclamationmark.triangle',
  android: 'warning',
  web: 'warning',
} as const;
const TRASH_ICON = { ios: 'trash', android: 'delete', web: 'delete' } as const;

type MovementForm = {
  type: 'movement';
  id: number | null;
  kind: MovementKind;
  value: string;
  date: string;
  note: string;
};
type ValuationForm = { type: 'valuation'; value: string; date: string };
type Form = MovementForm | ValuationForm;

/** Ação que pode ser desfeita pela barra "Desfazer". */
type Undo = { text: string; run: () => Promise<void> };

function kindLabel(kind: MovementKind): string {
  return kind === 'deposit' ? 'Aporte' : 'Retirada';
}

function movementSavedLabel(kind: MovementKind, edited: boolean): string {
  if (kind === 'deposit') return edited ? 'Aporte atualizado' : 'Aporte salvo';
  return edited ? 'Retirada atualizada' : 'Retirada salva';
}

export default function InvestmentScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const params = useLocalSearchParams<{ id: string }>();
  const id = Number(params.id);
  const [detail, setDetail] = useState<InvestmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [error, setError] = useState('');
  const undoToast = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(Number.isInteger(id) ? await getInvestment(db, id) : null);
    } catch (cause) {
      reportError('Investimento: carregar', cause);
      setError('Não foi possível carregar o investimento. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db, id]);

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
    } catch (reason) {
      reportError('Investimento: salvar', reason);
      showToast({ type: 'error', message: reason instanceof TypeError ? reason.message : failure });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator
          accessibilityLabel="Carregando investimento"
          color={colors.text}
          style={styles.flex}
        />
      </ThemedView>
    );
  }

  if (!detail) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.flex}>
          <View style={styles.content}>
            <BackButton />
            <ThemedText type="subtitle">Investimento não encontrado.</ThemedText>
            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
            ) : null}
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const investment = detail;
  const { summary } = investment;

  function openMovement(kind: MovementKind) {
    setForm({ type: 'movement', id: null, kind, value: '', date: localDateString(), note: '' });
    setError('');
  }

  function editMovement(movement: InvestmentMovement) {
    setForm({
      type: 'movement',
      id: movement.id,
      kind: movement.kind,
      value: formatCentsForInput(movement.amountCents),
      date: movement.date,
      note: movement.note ?? '',
    });
    setError('');
  }

  function openValuation() {
    setForm({
      type: 'valuation',
      value: summary.currentCents === null ? '' : formatCentsForInput(summary.currentCents),
      date: localDateString(),
    });
    setError('');
  }

  async function saveForm() {
    if (!form) return;
    const cents = parseCents(form.value);
    if (form.type === 'valuation') {
      if (cents === null) {
        setError('Informe o valor atual (pode ser zero).');
        return;
      }
      await act(
        async () => {
          await insertValuation(db, investment.id, cents, form.date);
          setForm(null);
        },
        'Não foi possível salvar o valor. Tente novamente.',
        'Valor atualizado',
      );
      return;
    }
    if (!isPositiveCents(cents)) {
      setError('Informe um valor maior que zero.');
      return;
    }
    const input = { kind: form.kind, amountCents: cents, date: form.date, note: form.note };
    await act(
      async () => {
        if (form.id) await updateMovement(db, form.id, input);
        else await insertMovement(db, investment.id, input);
        setForm(null);
      },
      'Não foi possível salvar. Tente novamente.',
      movementSavedLabel(form.kind, form.id !== null),
    );
  }

  function removeMovement(movement: InvestmentMovement) {
    void act(async () => {
      await deleteMovement(db, movement.id);
      if (form?.type === 'movement' && form.id === movement.id) setForm(null);
      offerUndo({
        text: `${kindLabel(movement.kind)} de ${formatCents(movement.amountCents)} excluído.`,
        run: async () => {
          await insertMovement(db, investment.id, movement);
        },
      });
    }, 'Não foi possível excluir.');
  }

  function removeValuation(valuation: InvestmentValuation) {
    void act(async () => {
      await deleteValuation(db, valuation.id);
      offerUndo({
        text: `Atualização de ${formatDateForDisplay(valuation.date)} excluída.`,
        run: async () => {
          await insertValuation(db, investment.id, valuation.valueCents, valuation.date);
        },
      });
    }, 'Não foi possível excluir.');
  }

  function saveRename() {
    if (rename === null) return;
    if (!rename.trim()) {
      setError('Informe o nome do investimento.');
      return;
    }
    void act(
      async () => {
        await renameInvestment(db, investment.id, rename);
        setRename(null);
      },
      'Não foi possível renomear.',
      'Nome atualizado',
    );
  }

  function archive() {
    void act(
      async () => {
        await archiveInvestment(db, investment.id, localDateString());
        setForm(null);
      },
      'Não foi possível arquivar.',
      'Investimento arquivado',
    );
  }

  function restore() {
    void act(
      () => restoreInvestment(db, investment.id),
      'Não foi possível restaurar.',
      'Investimento restaurado',
    );
  }

  const warning =
    summary.movementsAfterValuation > 0
      ? summary.valuationDate
        ? `${summary.movementsAfterValuation === 1 ? 'Há 1 movimento' : `Há ${summary.movementsAfterValuation} movimentos`} depois da última atualização (${formatDateForDisplay(summary.valuationDate)}). Atualize o valor para o rendimento ficar certo.`
        : 'Ainda sem valor atual. Toque em "Atualizar valor" para ver o rendimento.'
      : '';

  function renderForm(current: Form) {
    const isValuation = current.type === 'valuation';
    const title = isValuation
      ? 'Atualizar valor'
      : current.id
        ? 'Editar movimento'
        : current.kind === 'deposit'
          ? 'Novo aporte'
          : 'Nova retirada';
    const dateLabel = isValuation
      ? 'da atualização'
      : current.kind === 'deposit'
        ? 'do aporte'
        : 'da retirada';
    return (
      <Card style={styles.form}>
        <ThemedText type="subtitle">{title}</ThemedText>
        {current.type === 'movement' ? (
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
                    name={option.kind === 'deposit' ? DEPOSIT_ICON : WITHDRAW_ICON}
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
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Quanto o investimento vale hoje, como aparece no banco ou na corretora. Fica salvo no
            histórico.
          </ThemedText>
        )}

        <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
          {isValuation ? 'Valor atual' : 'Valor'}
        </ThemedText>
        <MoneyInput
          value={current.value}
          onChangeText={(value) => {
            setForm({ ...current, value });
            setError('');
          }}
          accessibilityLabel={isValuation ? 'Novo valor atual' : 'Valor do movimento'}
          autoFocus={!('id' in current && current.id)}
          style={[fieldStyles.input, { backgroundColor: colors.background, color: colors.text }]}
        />

        <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
          Data
        </ThemedText>
        <DateChips
          value={current.date}
          onChange={(date) => setForm({ ...current, date })}
          label={dateLabel}
        />

        {current.type === 'movement' ? (
          <>
            <ThemedText type="smallBold" themeColor="textSecondary" style={fieldStyles.label}>
              Observação (opcional)
            </ThemedText>
            <TextInput
              value={current.note}
              onChangeText={(note) => setForm({ ...current, note })}
              placeholder="Ex.: 13º salário"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Observação do movimento"
              returnKeyType="done"
              onSubmitEditing={() => void saveForm()}
              style={[
                fieldStyles.input,
                { backgroundColor: colors.background, color: colors.text },
              ]}
            />
          </>
        ) : null}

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
            label="Salvar"
            accessibilityLabel={isValuation ? 'Salvar valor atual' : 'Salvar movimento'}
            onPress={() => void saveForm()}
            loading={busy}
            style={styles.saveButton}
          />
        </View>
      </Card>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.topBar}>
              <BackButton />
              {rename === null ? (
                <IconButton
                  icon={{ ios: 'pencil', android: 'edit', web: 'edit' }}
                  accessibilityLabel={`Renomear ${investment.name}`}
                  onPress={() => {
                    setRename(investment.name);
                    setError('');
                  }}
                />
              ) : null}
            </View>

            {rename !== null ? (
              <Card style={styles.form}>
                <TextInput
                  value={rename}
                  onChangeText={(name) => {
                    setRename(name);
                    setError('');
                  }}
                  accessibilityLabel="Novo nome do investimento"
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={saveRename}
                  style={[
                    fieldStyles.input,
                    { backgroundColor: colors.background, color: colors.text },
                  ]}
                />
                <View style={styles.formActions}>
                  <Button
                    variant="ghost"
                    label="Cancelar"
                    onPress={() => {
                      setRename(null);
                      setError('');
                    }}
                  />
                  <Button
                    variant="primary"
                    label="Salvar nome"
                    onPress={saveRename}
                    loading={busy}
                    style={styles.saveButton}
                  />
                </View>
              </Card>
            ) : (
              <ThemedText type="title">{investment.name}</ThemedText>
            )}

            {investment.archivedAt ? (
              <Card style={styles.notice}>
                <AppIcon
                  name={{ ios: 'archivebox', android: 'inventory_2', web: 'inventory_2' }}
                  color={colors.textSecondary}
                  size={20}
                />
                <ThemedText type="small" style={styles.flex}>
                  Arquivado em {formatDateForDisplay(investment.archivedAt)}. O histórico continua
                  aqui.
                </ThemedText>
                <Button
                  label="Restaurar"
                  onPress={restore}
                  disabled={busy}
                  style={{ backgroundColor: colors.background }}
                />
              </Card>
            ) : null}

            <View style={[styles.hero, { backgroundColor: colors.accent }]}>
              <ThemedText type="smallBold" style={styles.onAccentMuted}>
                Valor atual
              </ThemedText>
              <ThemedText
                type="display"
                adjustsFontSizeToFit
                numberOfLines={1}
                style={styles.onAccent}
                accessibilityLabel={`Valor atual ${summary.currentCents === null ? 'sem atualização' : formatCents(summary.currentCents)}`}
              >
                {summary.currentCents === null ? '—' : formatCents(summary.currentCents)}
              </ThemedText>
              <ThemedText type="caption" style={styles.onAccentMuted}>
                {summary.valuationDate
                  ? `Atualizado em ${formatDateForDisplay(summary.valuationDate)}`
                  : 'Ainda sem atualização'}
              </ThemedText>
              <View style={styles.heroGrid}>
                {[
                  { label: 'Aportes', value: formatCents(summary.depositsCents) },
                  { label: 'Retirado', value: formatCents(summary.withdrawnCents) },
                  { label: 'Total investido', value: formatCents(summary.investedCents) },
                  {
                    label: 'Rendimento',
                    value:
                      summary.yieldCents === null ? '—' : formatSignedCents(summary.yieldCents),
                  },
                ].map((stat) => (
                  <View key={stat.label} style={styles.heroStat}>
                    <ThemedText type="caption" style={styles.onAccentMuted}>
                      {stat.label}
                    </ThemedText>
                    <ThemedText
                      type="defaultSemiBold"
                      style={[styles.onAccent, styles.number]}
                      accessibilityLabel={`${stat.label} ${stat.value === '—' ? 'sem valor atual' : stat.value}`}
                    >
                      {stat.value}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </View>

            {warning ? (
              <Card style={styles.notice} accessibilityRole="alert">
                <View style={[styles.bubble, { backgroundColor: colors.background }]}>
                  <AppIcon name={WARNING_ICON} color={colors.text} size={18} />
                </View>
                <ThemedText type="small" style={styles.flex}>
                  {warning}
                </ThemedText>
              </Card>
            ) : null}

            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
            ) : null}

            {form ? (
              renderForm(form)
            ) : !investment.archivedAt ? (
              <View style={styles.actions}>
                <Button
                  variant="primary"
                  large
                  icon={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }}
                  label="Atualizar valor"
                  onPress={openValuation}
                />
                <View style={styles.actionRow}>
                  <Button
                    icon={DEPOSIT_ICON}
                    label="Aporte"
                    accessibilityLabel="Registrar aporte"
                    onPress={() => openMovement('deposit')}
                    style={styles.flex}
                  />
                  <Button
                    icon={WITHDRAW_ICON}
                    label="Retirada"
                    accessibilityLabel="Registrar retirada"
                    onPress={() => openMovement('withdrawal')}
                    style={styles.flex}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                MOVIMENTOS
              </ThemedText>
              <Card style={styles.list}>
                {investment.movements.length === 0 ? (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.emptyRow}>
                    Nenhum aporte ou retirada ainda.
                  </ThemedText>
                ) : (
                  investment.movements.map((movement, index) => {
                    const deposit = movement.kind === 'deposit';
                    const label = kindLabel(movement.kind);
                    const isLast = index === investment.movements.length - 1;
                    return (
                      <View
                        key={movement.id}
                        style={[
                          styles.row,
                          !isLast && {
                            borderBottomColor: colors.border,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => editMovement(movement)}
                          disabled={!!investment.archivedAt}
                          accessibilityRole="button"
                          accessibilityLabel={`Editar ${label.toLowerCase()} de ${formatCents(movement.amountCents)} em ${formatDateForDisplay(movement.date)}`}
                          style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                        >
                          <View
                            style={[
                              styles.bubble,
                              { backgroundColor: deposit ? colors.dataSoft : colors.background },
                            ]}
                          >
                            <AppIcon
                              name={deposit ? DEPOSIT_ICON : WITHDRAW_ICON}
                              color={deposit ? colors.data : colors.textSecondary}
                              size={18}
                            />
                          </View>
                          <View style={styles.flex}>
                            <ThemedText type="smallBold" numberOfLines={1}>
                              {label}
                            </ThemedText>
                            <ThemedText type="caption" themeColor="textSecondary">
                              {formatDateForDisplay(movement.date)}
                            </ThemedText>
                            {movement.note ? (
                              <ThemedText
                                type="caption"
                                themeColor="textSecondary"
                                numberOfLines={2}
                              >
                                {movement.note}
                              </ThemedText>
                            ) : null}
                          </View>
                          <ThemedText type="defaultSemiBold" style={styles.number}>
                            {deposit ? '+' : '−'}
                            {formatCents(movement.amountCents)}
                          </ThemedText>
                        </Pressable>
                        <IconButton
                          icon={TRASH_ICON}
                          accessibilityLabel={`Excluir ${label.toLowerCase()} de ${formatCents(movement.amountCents)} em ${formatDateForDisplay(movement.date)}`}
                          color={colors.danger}
                          onPress={() => removeMovement(movement)}
                          disabled={busy}
                          style={{ backgroundColor: colors.background }}
                        />
                      </View>
                    );
                  })
                )}
              </Card>
            </View>

            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                HISTÓRICO DO VALOR
              </ThemedText>
              <Card style={styles.list}>
                {investment.valuations.length === 0 ? (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.emptyRow}>
                    Cada &quot;Atualizar valor&quot; fica guardado aqui com a data.
                  </ThemedText>
                ) : (
                  investment.valuations.map((valuation, index) => {
                    const isLast = index === investment.valuations.length - 1;
                    return (
                      <View
                        key={valuation.id}
                        style={[
                          styles.row,
                          !isLast && {
                            borderBottomColor: colors.border,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                          },
                        ]}
                      >
                        <View style={styles.rowMain}>
                          <View style={styles.flex}>
                            <ThemedText type="smallBold">
                              {formatDateForDisplay(valuation.date)}
                            </ThemedText>
                            {index === 0 ? (
                              <ThemedText type="caption" themeColor="textSecondary">
                                Valor atual
                              </ThemedText>
                            ) : null}
                          </View>
                          <ThemedText type="defaultSemiBold" style={styles.number}>
                            {formatCents(valuation.valueCents)}
                          </ThemedText>
                        </View>
                        <IconButton
                          icon={TRASH_ICON}
                          accessibilityLabel={`Excluir atualização de ${formatDateForDisplay(valuation.date)}`}
                          color={colors.danger}
                          onPress={() => removeValuation(valuation)}
                          disabled={busy || !!investment.archivedAt}
                          style={{ backgroundColor: colors.background }}
                        />
                      </View>
                    );
                  })
                )}
              </Card>
            </View>

            {!investment.archivedAt ? (
              <Button
                variant="ghost"
                icon={{ ios: 'archivebox', android: 'inventory_2', web: 'inventory_2' }}
                label="Arquivar investimento"
                accessibilityLabel={`Arquivar ${investment.name}`}
                onPress={archive}
                disabled={busy}
                style={styles.archiveButton}
              />
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  content: {
    padding: ScreenPadding,
    paddingTop: Spacing.two,
    paddingBottom: 96,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pressed: { opacity: 0.7 },
  hero: { borderRadius: Radius.hero, padding: Spacing.four - 2, gap: Spacing.one },
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  heroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: Spacing.three,
    marginTop: Spacing.three,
  },
  heroStat: { width: '50%', gap: 2 },
  number: { fontVariant: ['tabular-nums'] },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  bubble: {
    width: 36,
    height: 36,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { gap: Spacing.two },
  actionRow: { flexDirection: 'row', gap: Spacing.two },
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
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  saveButton: { minWidth: 120 },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8 },
  list: { paddingVertical: Spacing.one },
  emptyRow: { paddingVertical: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: MinTouch,
  },
  archiveButton: { alignSelf: 'center' },
});
