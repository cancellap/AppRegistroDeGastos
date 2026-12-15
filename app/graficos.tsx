import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getCategories,
  getMonthlyReport,
  getSpendingHistory,
  type MonthHistoryPoint,
} from '@/../src/db';
import { localDateString } from '@/../src/domain/date';
import { donutSlices, type DonutSlice } from '@/../src/domain/insights';
import { formatCents } from '@/../src/domain/money';
import { isValidMonthString, monthTitle, shiftMonthString } from '@/../src/domain/month';
import { BackButton } from '@/components/back-button';
import { Donut, sliceColor } from '@/components/charts/donut';
import { MonthBars, shortMonth } from '@/components/charts/month-bars';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MaxContentWidth, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { reportError } from '@/../src/feedback/error-log';

const HISTORY_MONTHS = 6;

function percentLabel(share: number): string {
  const percent = share * 100;
  return percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

export default function ChartsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useTheme();
  const params = useLocalSearchParams<{ month?: string }>();
  const [month, setMonth] = useState(() =>
    params.month && isValidMonthString(params.month) ? params.month : localDateString().slice(0, 7),
  );
  const [slices, setSlices] = useState<DonutSlice[]>([]);
  const [totalCents, setTotalCents] = useState(0);
  const [history, setHistory] = useState<MonthHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        setError('');
        try {
          const [report, categories, points] = await Promise.all([
            getMonthlyReport(db, month),
            getCategories(db),
            getSpendingHistory(db, month, HISTORY_MONTHS),
          ]);
          if (!active) return;
          const colorById = new Map(categories.map((category) => [category.id, category.color]));
          setSlices(
            donutSlices(
              report.categories.map((category) => ({
                key: String(category.categoryId),
                label: category.categoryName,
                cents: category.totalCents,
                color: colorById.get(category.categoryId) ?? null,
              })),
            ),
          );
          setTotalCents(report.totalCents);
          setHistory(points);
        } catch (cause) {
          reportError('Gráficos: carregar', cause);
          if (active) setError('Não foi possível carregar os gráficos. Tente novamente.');
        } finally {
          if (active) setLoading(false);
        }
      }
      void load();
      return () => {
        active = false;
      };
    }, [db, month]),
  );

  const withSpending = history.filter((point) => point.spentCents > 0);
  const averageCents = withSpending.length
    ? Math.round(
        withSpending.reduce((sum, point) => sum + point.spentCents, 0) / withSpending.length,
      )
    : 0;
  const previous = history.length > 1 ? history[history.length - 2] : null;
  const change =
    previous && previous.spentCents > 0
      ? Math.round(((totalCents - previous.spentCents) / previous.spentCents) * 100)
      : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <BackButton />
            <View style={styles.arrows}>
              <IconButton
                onPress={() => setMonth((current) => shiftMonthString(current, -1))}
                accessibilityLabel="Mês anterior"
                icon={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
              />
              <IconButton
                onPress={() => setMonth((current) => shiftMonthString(current, 1))}
                accessibilityLabel="Próximo mês"
                icon={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              />
            </View>
          </View>
          <View style={styles.titleBlock}>
            <ThemedText type="title">Gráficos</ThemedText>
            <ThemedText themeColor="textSecondary">{monthTitle(month)}</ThemedText>
          </View>

          {loading ? (
            <ActivityIndicator accessibilityLabel="Carregando gráficos" color={colors.text} />
          ) : error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : (
            <>
              <Card style={styles.card}>
                <ThemedText type="subtitle">Para onde foi o dinheiro</ThemedText>
                {slices.length === 0 ? (
                  <ThemedText themeColor="textSecondary">Nenhum gasto neste mês.</ThemedText>
                ) : (
                  <>
                    <View style={styles.donut}>
                      <Donut slices={slices}>
                        <ThemedText type="caption" themeColor="textSecondary">
                          Gasto no mês
                        </ThemedText>
                        <ThemedText type="subtitle" style={styles.tabular}>
                          {formatCents(totalCents)}
                        </ThemedText>
                      </Donut>
                    </View>
                    <View>
                      {slices.map((slice, index) => {
                        const content = (
                          <>
                            <View
                              style={[
                                styles.swatch,
                                { backgroundColor: sliceColor(slice, colors.textSecondary) },
                              ]}
                            />
                            <ThemedText numberOfLines={1} style={styles.legendName}>
                              {slice.label}
                            </ThemedText>
                            <ThemedText
                              type="small"
                              themeColor="textSecondary"
                              style={styles.tabular}
                            >
                              {percentLabel(slice.share)}
                            </ThemedText>
                            <ThemedText
                              type="defaultSemiBold"
                              style={[styles.tabular, styles.legendValue]}
                            >
                              {formatCents(slice.cents)}
                            </ThemedText>
                          </>
                        );
                        const rowStyle = [
                          styles.legendRow,
                          index > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.border,
                          },
                        ];
                        return slice.key === 'outras' ? (
                          <View key={slice.key} style={rowStyle}>
                            {content}
                          </View>
                        ) : (
                          <Pressable
                            key={slice.key}
                            onPress={() =>
                              router.push({
                                pathname: '/explore',
                                params: { month, categoryId: slice.key },
                              } as never)
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`${slice.label}: ${formatCents(slice.cents)}, ${percentLabel(slice.share)} do mês. Ver gastos`}
                            style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
                          >
                            {content}
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}
              </Card>

              <Card style={styles.card}>
                <ThemedText type="subtitle">Mês a mês</ThemedText>
                <View style={styles.stats}>
                  <View style={styles.stat}>
                    <ThemedText type="caption" themeColor="textSecondary">
                      Em {shortMonth(month)}
                    </ThemedText>
                    <ThemedText type="defaultSemiBold" style={styles.tabular}>
                      {formatCents(totalCents)}
                    </ThemedText>
                  </View>
                  <View style={styles.stat}>
                    <ThemedText type="caption" themeColor="textSecondary">
                      Média ({HISTORY_MONTHS} meses)
                    </ThemedText>
                    <ThemedText type="defaultSemiBold" style={styles.tabular}>
                      {formatCents(averageCents)}
                    </ThemedText>
                  </View>
                  {change !== null && previous ? (
                    <View style={styles.stat}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        Contra {shortMonth(previous.month)}
                      </ThemedText>
                      <ThemedText
                        type="defaultSemiBold"
                        style={[styles.tabular, change > 0 ? { color: colors.danger } : null]}
                      >
                        {change > 0 ? `+${change}%` : `${change}%`}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
                <MonthBars points={history} selected={month} onSelect={setMonth} />
              </Card>
            </>
          )}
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
    paddingBottom: 48,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrows: { flexDirection: 'row', gap: Spacing.two },
  titleBlock: { gap: Spacing.half },
  card: { gap: Spacing.three },
  donut: { alignItems: 'center', paddingVertical: Spacing.two },
  legendRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
  },
  swatch: { width: 12, height: 12, borderRadius: 4 },
  legendName: { flex: 1, minWidth: 0 },
  legendValue: { minWidth: 96, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.four, rowGap: Spacing.two },
  stat: { gap: Spacing.half },
  pressed: { opacity: 0.7 },
});
