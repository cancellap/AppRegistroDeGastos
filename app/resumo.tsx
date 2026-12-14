import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getMonthlyReport, type MonthlyReport } from '@/../src/db';
import { localDateString } from '@/../src/domain/date';
import { formatCents } from '@/../src/domain/money';
import { Colors, MaxContentWidth, ScreenPadding, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-');
  const names = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  return `${names[Number(monthNumber) - 1]} de ${year}`;
}

export default function SummaryScreen() {
  const db = useSQLiteContext();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const month = localDateString().slice(0, 7);

  const load = useCallback(async () => {
    setError('');
    try {
      setReport(await getMonthlyReport(db, month));
    } catch {
      setError('Não foi possível carregar o resumo do mês. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [db, month]);

  useEffect(() => {
    const task = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(task);
  }, [load]);

  if (loading) {
    return <ActivityIndicator accessibilityLabel="Carregando resumo" color={colors.text} style={styles.loader} />;
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="title">Resumo do mês</ThemedText>
          <ThemedText type="subtitle" accessibilityLabel={`Mês ${formatMonth(month)}`}>
            {formatMonth(month)}
          </ThemedText>
          {error ? <ThemedText accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</ThemedText> : null}
          {!error && report ? (
            <>
              <View style={[styles.totalCard, { backgroundColor: colors.backgroundElement }]}>
                <ThemedText themeColor="textSecondary">Total do mês</ThemedText>
                <ThemedText type="title" accessibilityLabel={`Total ${formatCents(report.totalCents)}`}>
                  {formatCents(report.totalCents)}
                </ThemedText>
              </View>
              <ThemedText type="subtitle">Por categoria</ThemedText>
              {report.categories.length === 0 ? (
                <ThemedText themeColor="textSecondary" style={styles.empty}>
                  Nenhum gasto neste mês.
                </ThemedText>
              ) : report.categories.map((category) => (
                <View
                  key={category.categoryId}
                  style={[styles.categoryRow, { backgroundColor: colors.backgroundElement }]}
                  accessibilityLabel={`${category.categoryName}${category.categoryArchived ? ' (arquivada)' : ''}: ${formatCents(category.totalCents)}`}
                >
                  <ThemedText>
                    {category.categoryName}{category.categoryArchived ? ' (arquivada)' : ''}
                  </ThemedText>
                  <ThemedText type="smallBold">{formatCents(category.totalCents)}</ThemedText>
                </View>
              ))}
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
  content: { paddingHorizontal: ScreenPadding, paddingTop: Spacing.two, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.two },
  loader: { flex: 1 },
  totalCard: { padding: Spacing.four, borderRadius: 16, gap: Spacing.one, marginVertical: Spacing.two },
  categoryRow: { minHeight: 52, padding: Spacing.three, borderRadius: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  empty: { marginTop: Spacing.two },
  error: { marginTop: Spacing.two },
});
