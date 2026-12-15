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
import {
  comparisonBar,
  formatPercent,
  formatSignedCents,
  summarizePortfolio,
  yieldText,
  type Portfolio,
  type PortfolioItem,
} from '@/../src/domain/investments';
import { formatCents } from '@/../src/domain/money';
import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AddExpenseButton } from '@/components/ui/add-expense-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fieldStyles } from '@/components/ui/field-styles';
import { ProgressBar } from '@/components/ui/progress-bar';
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

const CHART_ICON = {
  ios: 'chart.line.uptrend.xyaxis',
  android: 'trending_up',
  web: 'trending_up',
} as const;
/** Trilho da barra sobre o cartão lima. */
const HERO_TRACK = 'rgba(23, 24, 27, 0.14)';
const WARNING_ICON = {
  ios: 'exclamationmark.triangle',
  android: 'warning',
  web: 'warning',
} as const;

/**
 * O ajuste automático de fonte não existe na web; valores longos
 * (R$ 18.845,45) diminuem um pouco para caber sem reticências.
 */
function displaySize(text: string) {
  if (text.length > 15) return { fontSize: 30, lineHeight: 36 };
  if (text.length > 12) return { fontSize: 36, lineHeight: 42 };
  if (text.length > 10) return { fontSize: 42, lineHeight: 48 };
  return null;
}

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
    } catch (cause) {
      reportError('Investimentos: carregar', cause);
      setError('Não foi possível carregar os investimentos. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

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
      reportError('Investimentos: criar', reason);
      setError(
        reason instanceof TypeError ? reason.message : 'Não foi possível criar. Tente novamente.',
      );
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
    } catch (cause) {
      reportError('Investimentos: restaurar', cause);
      setError('Não foi possível restaurar.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator
          accessibilityLabel="Carregando investimentos"
          color={colors.text}
          style={styles.flex}
        />
      </ThemedView>
    );
  }

  const active = investments.filter((investment) => !investment.archivedAt);
  const archived = investments.filter((investment) => investment.archivedAt);
  const portfolio = summarizePortfolio(active);
  const byId = new Map(active.map((investment) => [investment.id, investment]));

  function renderHero({
    totalCents,
    investedCents,
    yieldCents,
    yieldRate,
    withoutValuation,
  }: Portfolio) {
    const bar = comparisonBar(investedCents, yieldCents);
    const negative = yieldCents < 0;
    const yieldRateText = yieldRate === null ? '' : formatPercent(yieldRate, { signed: true });
    const yieldLabel = `${formatSignedCents(yieldCents)}${yieldRateText ? ` (${yieldRateText})` : ''}`;
    const totalText = formatCents(totalCents);
    return (
      <View style={[styles.hero, { backgroundColor: colors.accent }]}>
        <ThemedText type="smallBold" style={styles.onAccentMuted}>
          Valor total
        </ThemedText>
        <ThemedText
          type="display"
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[styles.onAccent, styles.number, displaySize(totalText)]}
          accessibilityLabel={`Valor total dos investimentos ${totalText}`}
        >
          {totalText}
        </ThemedText>
        {bar ? (
          <View
            style={[styles.compareTrack, { backgroundColor: HERO_TRACK }]}
            accessibilityLabel={`Investido ${formatCents(investedCents)}, ${negative ? 'perda' : 'rendimento'} ${yieldLabel}`}
          >
            <View
              style={[
                styles.compareSegment,
                { width: `${bar.keptPercent}%`, backgroundColor: Colors.light.onAccent },
              ]}
            />
            {bar.gainPercent > 0 ? (
              <View
                style={[
                  styles.compareSegment,
                  { width: `${bar.gainPercent}%`, backgroundColor: Colors.light.data },
                ]}
              />
            ) : null}
            {bar.lossPercent > 0 ? (
              <View
                style={[
                  styles.compareSegment,
                  { width: `${bar.lossPercent}%`, backgroundColor: Colors.light.danger },
                ]}
              />
            ) : null}
          </View>
        ) : null}
        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <View style={styles.legend}>
              <View style={[styles.dot, { backgroundColor: Colors.light.onAccent }]} />
              <ThemedText type="caption" style={styles.onAccentMuted}>
                Investido
              </ThemedText>
            </View>
            <ThemedText
              type="defaultSemiBold"
              style={[styles.onAccent, styles.number]}
              accessibilityLabel={`Total investido ${formatCents(investedCents)}`}
            >
              {formatCents(investedCents)}
            </ThemedText>
          </View>
          <View style={[styles.heroStat, styles.alignEnd]}>
            <View style={styles.legend}>
              <View
                style={[
                  styles.dot,
                  { backgroundColor: negative ? Colors.light.danger : Colors.light.data },
                ]}
              />
              <ThemedText type="caption" style={styles.onAccentMuted}>
                {negative ? 'Rendimento (perda)' : 'Rendimento'}
              </ThemedText>
            </View>
            <ThemedText
              type="defaultSemiBold"
              style={[styles.onAccent, styles.number]}
              accessibilityLabel={`Rendimento total ${yieldLabel}`}
            >
              {formatSignedCents(yieldCents)}
            </ThemedText>
            {yieldRateText ? (
              <ThemedText type="caption" style={[styles.onAccentMuted, styles.number]}>
                {yieldRateText} sobre o investido
              </ThemedText>
            ) : null}
          </View>
        </View>
        {withoutValuation > 0 ? (
          <ThemedText type="caption" style={styles.onAccentMuted}>
            {withoutValuation === 1
              ? '1 investimento sem valor atual: entra no total pelo valor investido.'
              : `${withoutValuation} investimentos sem valor atual: entram no total pelo valor investido.`}
          </ThemedText>
        ) : null}
      </View>
    );
  }

  function renderInvestment({ id, share }: PortfolioItem) {
    const investment = byId.get(id);
    if (!investment) return null;
    const { summary } = investment;
    const shareText = formatPercent(share);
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
            <ThemedText type="defaultSemiBold" numberOfLines={1} style={styles.flex}>
              {investment.name}
            </ThemedText>
            {stale ? (
              <View style={[styles.tag, { backgroundColor: colors.background }]}>
                <AppIcon name={WARNING_ICON} color={colors.text} size={14} />
                <ThemedText type="caption">Desatualizado</ThemedText>
              </View>
            ) : null}
            <AppIcon
              name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              color={colors.textSecondary}
              size={18}
            />
          </View>
          <View style={styles.valueRow}>
            <View style={styles.flex}>
              <ThemedText type="caption" themeColor="textSecondary">
                Valor atual
              </ThemedText>
              <ThemedText
                type="subtitle"
                style={styles.number}
                accessibilityLabel={`Valor atual de ${investment.name}: ${summary.currentCents === null ? 'sem atualização' : formatCents(summary.currentCents)}`}
              >
                {summary.currentCents === null ? '—' : formatCents(summary.currentCents)}
              </ThemedText>
            </View>
            <View style={styles.alignEnd}>
              <ThemedText type="caption" themeColor="textSecondary">
                Investido
              </ThemedText>
              <ThemedText type="smallBold" style={styles.number}>
                {formatCents(summary.investedCents)}
              </ThemedText>
            </View>
          </View>
          <ThemedText
            type="small"
            style={{
              color:
                summary.yieldCents !== null && summary.yieldCents < 0
                  ? colors.danger
                  : colors.textSecondary,
            }}
          >
            {yieldText(summary.yieldCents)}
          </ThemedText>
          <View style={styles.share}>
            <View style={styles.flex}>
              <ProgressBar
                value={share > 0 ? Math.max(2, share * 100) : 0}
                color={colors.data}
                trackColor={colors.background}
              />
            </View>
            <ThemedText
              type="smallBold"
              style={styles.number}
              accessibilityLabel={`${investment.name}: ${shareText} do patrimônio`}
            >
              {shareText}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              do patrimônio
            </ThemedText>
          </View>
        </Card>
      </Pressable>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="title">Investimentos</ThemedText>

            {active.length > 0 ? renderHero(portfolio) : null}

            {newName !== null ? (
              <Card style={styles.form}>
                <ThemedText type="subtitle">Novo investimento</ThemedText>
                <TextInput
                  value={newName}
                  onChangeText={(name) => {
                    setNewName(name);
                    setError('');
                  }}
                  placeholder="Ex.: Caixinha, Bitcoin, Tesouro"
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel="Nome do investimento"
                  autoFocus
                  autoCapitalize="sentences"
                  returnKeyType="done"
                  onSubmitEditing={() => void create()}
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
                      setNewName(null);
                      setError('');
                    }}
                  />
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
                onPress={() => {
                  setNewName('');
                  setError('');
                }}
              />
            )}

            {error ? (
              <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
                {error}
              </ThemedText>
            ) : null}

            {active.length === 0 && newName === null ? (
              <Card style={styles.empty}>
                <View style={[styles.badge, { backgroundColor: colors.dataSoft }]}>
                  <AppIcon name={CHART_ICON} color={colors.data} size={26} />
                </View>
                <ThemedText type="defaultSemiBold">Nenhum investimento</ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                  Crie um investimento (ex.: Caixinha) e registre aportes, retiradas e o valor
                  atual. Nada disso entra nos gastos do mês.
                </ThemedText>
              </Card>
            ) : null}

            {portfolio.items.map(renderInvestment)}

            {archived.length > 0 ? (
              <View style={styles.section}>
                <Pressable
                  onPress={() => setShowArchived((value) => !value)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showArchived }}
                  accessibilityLabel={
                    showArchived ? 'Ocultar arquivados' : `Ver arquivados (${archived.length})`
                  }
                  style={styles.sectionToggle}
                >
                  <ThemedText
                    type="smallBold"
                    themeColor="textSecondary"
                    style={styles.sectionTitle}
                  >
                    ARQUIVADOS ({archived.length})
                  </ThemedText>
                  <AppIcon
                    name={
                      showArchived
                        ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
                        : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }
                    }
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
                          index < archived.length - 1 && {
                            borderBottomColor: colors.border,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => open(investment.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Abrir ${investment.name}`}
                          style={styles.flex}
                        >
                          <ThemedText type="smallBold" numberOfLines={1}>
                            {investment.name}
                          </ThemedText>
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
  formActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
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
  bubble: {
    width: 40,
    height: 40,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  hero: { borderRadius: Radius.hero, padding: Spacing.four - 2, gap: Spacing.two },
  onAccent: { color: Colors.light.onAccent },
  onAccentMuted: { color: Colors.light.onAccent, opacity: 0.72 },
  heroStats: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  heroStat: { flex: 1, gap: Spacing.half },
  legend: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  compareTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: Spacing.two,
  },
  compareSegment: { height: 10 },
  share: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8 },
  sectionToggle: {
    minHeight: MinTouch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  archived: { paddingVertical: Spacing.one },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
});
