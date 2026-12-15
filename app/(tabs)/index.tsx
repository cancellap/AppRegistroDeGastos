import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Animated, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BudgetAlertsCard } from '@/components/month/budget-alerts-card';
import { CategorySummaryList } from '@/components/month/category-summary-list';
import { MonthHero } from '@/components/month/month-hero';
import { MonthSelector } from '@/components/month/month-selector';
import { MonthShortcuts } from '@/components/month/month-shortcuts';
import { MoreLinks } from '@/components/month/more-links';
import { PlanNotice } from '@/components/month/plan-notice';
import { RecentExpenses } from '@/components/month/recent-expenses';
import { SpendingChartCard } from '@/components/month/spending-chart-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AddExpenseButton } from '@/components/ui/add-expense-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, ScreenPadding, Spacing } from '@/constants/theme';
import { localDateString } from '@/domain/date';
import { budgetAlerts, donutSlices } from '@/domain/insights';
import { isValidMonthString } from '@/domain/month';
import { useMonthData } from '@/hooks/use-month-data';
import { useMonthTransition } from '@/hooks/use-month-transition';
import { useTheme } from '@/hooks/use-theme';

const TOP_SLICES = 5;

export default function MonthScreen() {
  const router = useRouter();
  const colors = useTheme();
  const [month, setMonth] = useState(() => localDateString().slice(0, 7));

  // Tocar no resumo do mês (notificação) abre a aba já no mês resumido.
  const { mes: monthParam } = useLocalSearchParams<{ mes?: string }>();
  const [appliedMonthParam, setAppliedMonthParam] = useState<string | undefined>(undefined);
  if (monthParam !== appliedMonthParam) {
    setAppliedMonthParam(monthParam);
    if (monthParam && isValidMonthString(monthParam)) setMonth(monthParam);
  }

  const { data, loadedMonth, loading, error, reload } = useMonthData(month);
  const transition = useMonthTransition(loadedMonth);

  function changeMonth(next: string) {
    if (next === month) return;
    transition.prepare(month, next);
    setMonth(next);
  }

  const open = (href: Href) => router.push(href);
  const openCategory = (categoryId: number) =>
    open({ pathname: '/explore', params: { month, categoryId: String(categoryId) } } as Href);
  const openPlanning = () => open({ pathname: '/planejamento', params: { month } } as Href);

  const summary = data?.summary;
  const alerts = summary && !data.preview ? budgetAlerts(summary.categories) : [];
  const slices = summary
    ? donutSlices(
        summary.categories.map((category) => ({
          key: String(category.categoryId),
          label: category.categoryName,
          cents: category.spentCents,
          color: category.color ?? null,
        })),
        TOP_SLICES,
      )
    : [];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView contentContainerStyle={styles.content} accessibilityLabel="Conteúdo do mês">
          <MonthSelector
            month={month}
            onChange={changeMonth}
            onSearch={() => open({ pathname: '/explore', params: { busca: '1' } } as Href)}
          />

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
                onPress={() => void reload()}
                variant="primary"
                style={styles.alignStart}
              />
            </Card>
          ) : data && summary ? (
            <Animated.View key={loadedMonth} style={[styles.monthContent, transition.style]}>
              <MonthHero summary={summary} />
              {data.isNew ? (
                <PlanNotice
                  preview={data.preview}
                  inherited={data.inherited}
                  onAdjust={openPlanning}
                />
              ) : null}
              <BudgetAlertsCard alerts={alerts} onOpenCategory={openCategory} />
              <MonthShortcuts month={month} />
              <SpendingChartCard
                slices={slices}
                onPress={() => open({ pathname: '/graficos', params: { month } } as Href)}
              />
              <CategorySummaryList categories={summary.categories} onOpenCategory={openCategory} />
              <RecentExpenses
                transactions={data.transactions}
                onSeeAll={() => open({ pathname: '/explore', params: { month } } as Href)}
              />
              <MoreLinks />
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
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  monthContent: { gap: Spacing.three },
  loader: { marginTop: Spacing.five },
  stateBlock: { gap: Spacing.three },
  alignStart: { alignSelf: 'flex-start' },
});
