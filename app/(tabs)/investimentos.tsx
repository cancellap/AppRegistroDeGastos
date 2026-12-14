import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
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

import { createInvestment, getInvestments, restoreInvestment, type Investment } from '@/../src/db';
import { formatDateForDisplay } from '@/../src/domain/date';
import { yieldText } from '@/../src/domain/investments';
import { formatCents } from '@/../src/domain/money';
import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AddExpenseButton } from '@/components/ui/add-expense-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fieldStyles } from '@/components/ui/field-styles';
import { MaxContentWidth, MinTouch, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const CHART_ICON = { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' } as const;
const WARNING_ICON = { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' } as const;

export default function InvestmentsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useTheme();
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setInvestments(await getInvestments(db));
    } catch {
      setError('Não foi possível carregar os investimentos. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  function open(id: number) {
    router.push({ pathname: '/investimento/[id]', params: { id: String(id) } });
  }

  async function create() {
    if (newName === null) return;
    if (!newName.trim()) {
      setError('Informe o nome do investimento.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const id = await createInvestment(db, newName);
      setNewName(null);
      await load();
      open(id);
    } catch (reason) {
      setError(reason instanceof TypeError ? reason.message : 'Não foi possível criar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function restore(investment: Investment) {
    setBusy(true);
    setError('');
    try {
      await restoreInvestment(db, investment.id);
      await load();
    } catch {
      setError('Não foi possível restaurar.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator accessibilityLabel="Carregando investimentos" color={colors.text} style={styles.flex} />
      </ThemedView>
    );
  }

  const active = investments.filter((investment) => !investment.archivedAt);
  const archived = investments.filter((investment) => investment.archivedAt);

  function renderInvestment(investment: Investment) {
    const { summary } = investment;
    const stale = summary.currentCents !== null && summary.movementsAfterValuation > 0;
    return (
      <Pressable
        key={investment.id}
        onPress={() => open(investment.id)}
        accessibilityRole="button"
        accessibilityLabel={`Abrir ${investment.name}`}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <Card style={styles.item}>
          <View style={styles.itemHeader}>
            <View style={[styles.bubble, { backgroundColor: colors.dataSoft }]}>
              <AppIcon name={CHART_ICON} color={colors.data} size={20} />
            </View>
            <ThemedText type="defaultSemiBold" numberOfLines={1} style={styles.flex}>{investment.name}</ThemedText>
            {stale ? (
              <View style={[styles.tag, { backgroundColor: colors.background }]}>
                <AppIcon name={WARNING_ICON} color={colors.text} size={14} />
                <ThemedText type="caption">Desatualizado</ThemedText>
              </View>
            ) : null}
            <AppIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} color={colors.textSecondary} size={18} />
          </View>
          <View style={styles.valueRow}>
            <View style={styles.flex}>
              <ThemedText type="caption" themeColor="textSecondary">Valor atual</ThemedText>
              <ThemedText
                type="subtitle"
                style={styles.number}
                accessibilityLabel={`Valor atual de ${investment.name}: ${summary.currentCents === null ? 'sem atualização' : formatCents(summary.currentCents)}`}
              >
                {summary.currentCents === null ? '—' : formatCents(summary.currentCents)}
              </ThemedText>
            </View>
            <View style={styles.alignEnd}>
              <ThemedText type="caption" themeColor="textSecondary">Investido</ThemedText>
              <ThemedText type="smallBold" style={styles.number}>{formatCents(summary.investedCents)}</ThemedText>
            </View>
          </View>
          <ThemedText type="small" themeColor="textSecondary">{yieldText(summary.yieldCents)}</ThemedText>
        </Card>
      </Pressable>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="title">Investimentos</ThemedText>

            {newName !== null ? (
              <Card style={styles.form}>
                <ThemedText type="subtitle">Novo investimento</ThemedText>
                <TextInput
                  value={newName}
                  onChangeText={(name) => { setNewName(name); setError(''); }}
                  placeholder="Ex.: Caixinha, Bitcoin, Tesouro"
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel="Nome do investimento"
                  autoFocus
                  autoCapitalize="sentences"
                  returnKeyType="done"
                  onSubmitEditing={() => void create()}
                  style={[fieldStyles.input, { backgroundColor: colors.background, color: colors.text }]}
                />
                <View style={styles.formActions}>
                  <Button variant="ghost" label="Cancelar" onPress={() => { setNewName(null); setError(''); }} />
                  <Button
                    variant="primary"
                    label="Criar"
                    accessibilityLabel="Criar investimento"
                    onPress={() => void create()}
                    loading={busy}
                    style={styles.saveButton}
                  />
                </View>
              </Card>
            ) : (
              <Button
                variant="primary"
                large
                icon={{ ios: 'plus', android: 'add', web: 'add' }}
                label="Novo investimento"
                onPress={() => { setNewName(''); setError(''); }}
              />
            )}

            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>
            ) : null}

            {active.length === 0 && newName === null ? (
              <Card style={styles.empty}>
                <View style={[styles.badge, { backgroundColor: colors.dataSoft }]}>
                  <AppIcon name={CHART_ICON} color={colors.data} size={26} />
                </View>
                <ThemedText type="defaultSemiBold">Nenhum investimento</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  Crie um investimento (ex.: Caixinha) e registre aportes, retiradas e o valor atual. Nada disso entra nos gastos do mês.
                </ThemedText>
              </Card>
            ) : null}

            {active.map(renderInvestment)}

            {archived.length > 0 ? (
              <View style={styles.section}>
                <Pressable
                  onPress={() => setShowArchived((value) => !value)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showArchived }}
                  accessibilityLabel={showArchived ? 'Ocultar arquivados' : `Ver arquivados (${archived.length})`}
                  style={styles.sectionToggle}
                >
                  <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                    ARQUIVADOS ({archived.length})
                  </ThemedText>
                  <AppIcon
                    name={showArchived
                      ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
                      : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
                    color={colors.textSecondary}
                    size={18}
                  />
                </Pressable>
                {showArchived ? (
                  <Card style={styles.archived}>
                    {archived.map((investment, index) => (
                      <View
                        key={investment.id}
                        style={[
                          styles.archivedRow,
                          index < archived.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
                        ]}
                      >
                        <Pressable
                          onPress={() => open(investment.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Abrir ${investment.name}`}
                          style={styles.flex}
                        >
                          <ThemedText type="smallBold" numberOfLines={1}>{investment.name}</ThemedText>
                          <ThemedText type="caption" themeColor="textSecondary">
                            Arquivado em {formatDateForDisplay(investment.archivedAt ?? '')}
                          </ThemedText>
                        </Pressable>
                        <Button
                          label="Restaurar"
                          accessibilityLabel={`Restaurar ${investment.name}`}
                          onPress={() => void restore(investment)}
                          disabled={busy}
                          style={{ backgroundColor: colors.background }}
                        />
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
  flex: { flex: 1 },
  content: {
    padding: ScreenPadding,
    paddingTop: Spacing.three,
    paddingBottom: 112,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  pressed: { opacity: 0.8 },
  form: { gap: Spacing.two },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, marginTop: Spacing.two },
  saveButton: { minWidth: 120 },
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
  item: { gap: Spacing.three },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  bubble: { width: 40, height: 40, borderRadius: Radius.small, alignItems: 'center', justifyContent: 'center' },
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  alignEnd: { alignItems: 'flex-end' },
  number: { fontVariant: ['tabular-nums'] },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
  },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8 },
  sectionToggle: { minHeight: MinTouch, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  archived: { paddingVertical: Spacing.one },
  archivedRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
});
