import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { cancelInstallmentPlan, getInstallmentPlans, type InstallmentPlan } from '@/../src/db';
import { formatDateForDisplay, localDateString } from '@/../src/domain/date';
import { formatCents } from '@/../src/domain/money';
import { BackButton } from '@/components/back-button';
import { CategoryIcon } from '@/components/category-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

function planName(plan: InstallmentPlan): string {
  return plan.description || plan.categoryName;
}

function isOngoing(plan: InstallmentPlan): boolean {
  return plan.status === 'active' && plan.futureCount > 0;
}

/** Parcela já vencida mais recente, contando a partir da parcela inicial. */
function currentNumber(plan: InstallmentPlan): number {
  return plan.firstNumber - 1 + plan.paidCount;
}

function statusLine(plan: InstallmentPlan): string {
  if (plan.status === 'cancelled') return 'Cancelado';
  if (plan.futureCount === 0) return 'Quitado';
  return 'pagas';
}

export default function InstallmentsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [plans, setPlans] = useState<InstallmentPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setPlans(await getInstallmentPlans(db, localDateString()));
    } catch {
      setError('Não foi possível carregar os parcelamentos. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  async function cancel(plan: InstallmentPlan) {
    if (confirmId !== plan.id) {
      setConfirmId(plan.id);
      setMessage('');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const removed = await cancelInstallmentPlan(db, plan.id, localDateString());
      setMessage(`${planName(plan)} cancelado. ${removed === 1 ? '1 parcela futura removida' : `${removed} parcelas futuras removidas`}; as já pagas continuam.`);
      setConfirmId(null);
      await load();
    } catch {
      setError('Não foi possível cancelar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const ongoing = plans.filter(isOngoing);
  const finished = plans.filter((plan) => !isOngoing(plan));
  const owed = ongoing.reduce((total, plan) => total + plan.futureCents, 0);

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ActivityIndicator accessibilityLabel="Carregando parcelamentos" color={colors.text} style={styles.loader} />
      </ThemedView>
    );
  }

  function renderPlan(plan: InstallmentPlan) {
    const ongoingPlan = isOngoing(plan);
    const done = currentNumber(plan);
    const progress = Math.min(1, done / plan.installments);
    return (
      <View
        key={plan.id}
        style={[styles.card, { backgroundColor: colors.backgroundElement }, !ongoingPlan && styles.inactive]}
        accessible={false}
      >
        <View style={styles.cardRow}>
          <View style={[styles.iconBubble, { backgroundColor: colors.background }]}>
            <CategoryIcon icon={plan.icon} color={plan.color} size={20} />
          </View>
          <View style={styles.cardText}>
            <ThemedText type="smallBold" numberOfLines={1}>{planName(plan)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {plan.installments}x de {formatCents(plan.installmentCents)} · {plan.categoryName}
            </ThemedText>
          </View>
          <View style={styles.cardValue}>
            <ThemedText type="smallBold" accessibilityLabel={`${done} de ${plan.installments} parcelas pagas`}>
              {done}/{plan.installments}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{statusLine(plan)}</ThemedText>
          </View>
        </View>

        <View style={[styles.track, { backgroundColor: colors.background }]}>
          <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: plan.color }]} />
        </View>

        {ongoingPlan ? (
          <View style={styles.footer}>
            <View style={styles.footerText}>
              <ThemedText type="small" themeColor="textSecondary">
                Faltam {formatCents(plan.futureCents)}
              </ThemedText>
              {plan.nextDate ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Próxima em {formatDateForDisplay(plan.nextDate)}
                </ThemedText>
              ) : null}
            </View>
            <Pressable
              onPress={() => void cancel(plan)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={confirmId === plan.id ? `Confirmar cancelar ${planName(plan)}` : `Cancelar ${planName(plan)}`}
              style={[styles.secondary, { backgroundColor: colors.background }, busy && styles.disabled]}
            >
              <ThemedText type="smallBold" style={styles.danger}>
                {confirmId === plan.id ? 'Tocar de novo para cancelar' : 'Cancelar'}
              </ThemedText>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <ThemedText type="title" style={styles.title}>Parcelamentos</ThemedText>

          <View style={[styles.hero, { backgroundColor: colors.backgroundElement }]}>
            <ThemedText themeColor="textSecondary">Ainda a pagar</ThemedText>
            <ThemedText style={styles.heroValue} accessibilityLabel={`Total ainda a pagar ${formatCents(owed)}`}>
              {formatCents(owed)}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {ongoing.length === 1 ? '1 parcelamento em andamento' : `${ongoing.length} parcelamentos em andamento`}
            </ThemedText>
          </View>

          {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          {message ? <ThemedText accessibilityLiveRegion="polite" style={styles.success}>{message}</ThemedText> : null}

          {plans.length === 0 ? (
            <View style={[styles.empty, { backgroundColor: colors.backgroundElement }]}>
              <ThemedText type="smallBold">Nenhum parcelamento ainda</ThemedText>
              <ThemedText themeColor="textSecondary">
                Ao lançar uma compra parcelada, ligue “Parcelar” e escolha em quantas vezes. Cada parcela cai no seu mês.
              </ThemedText>
              <Pressable
                onPress={() => router.push('/lancamento' as never)}
                accessibilityRole="button"
                accessibilityLabel="Lançar um gasto"
                style={[styles.primary, { backgroundColor: colors.text }]}
              >
                <ThemedText style={{ color: colors.background }}>Lançar um gasto</ThemedText>
              </Pressable>
            </View>
          ) : null}

          {ongoing.length > 0 ? (
            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>EM ANDAMENTO</ThemedText>
              {ongoing.map(renderPlan)}
            </View>
          ) : null}
          {finished.length > 0 ? (
            <View style={styles.section}>
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>QUITADOS E CANCELADOS</ThemedText>
              {finished.map(renderPlan)}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  loader: { flex: 1 },
  content: { padding: Spacing.four, paddingBottom: Spacing.five, gap: Spacing.three },
  title: { fontSize: 34, lineHeight: 40 },
  hero: { borderRadius: 20, padding: Spacing.four, gap: Spacing.one },
  heroValue: { fontSize: 34, lineHeight: 42, fontWeight: '700' },
  empty: { borderRadius: 16, padding: Spacing.four, gap: Spacing.two },
  section: { gap: Spacing.two },
  sectionTitle: { letterSpacing: 0.8, marginTop: Spacing.two },
  card: { borderRadius: 16, padding: Spacing.three, gap: Spacing.two },
  inactive: { opacity: 0.7 },
  cardRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  iconBubble: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, gap: 2 },
  cardValue: { alignItems: 'flex-end', gap: 2 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  footerText: { flex: 1 },
  primary: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.one },
  secondary: { minHeight: 44, borderRadius: 22, paddingHorizontal: Spacing.three, justifyContent: 'center' },
  danger: { color: '#c62828' },
  disabled: { opacity: 0.5 },
  error: { color: '#c62828' },
  success: { color: '#18794e' },
});
