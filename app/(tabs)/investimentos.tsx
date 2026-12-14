import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AddExpenseButton } from '@/components/ui/add-expense-button';
import { Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function InvestmentsScreen() {
  const colors = useTheme();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content} edges={['top']}>
        <ThemedText type="title">Investimentos</ThemedText>
        <View style={[styles.empty, { backgroundColor: colors.backgroundElement }]}>
          <View style={[styles.badge, { backgroundColor: colors.dataSoft }]}>
            <AppIcon name={{ ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' }} color={colors.data} size={26} />
          </View>
          <ThemedText type="subtitle">Em breve.</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.body}>
            Acompanhe aqui seus investimentos e quanto eles rendem.
          </ThemedText>
        </View>
      </SafeAreaView>
      <AddExpenseButton />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: ScreenPadding, paddingTop: Spacing.three, gap: Spacing.four },
  empty: {
    borderRadius: Radius.hero,
    padding: Spacing.four,
    alignItems: 'center',
    gap: Spacing.two,
  },
  badge: {
    width: 56,
    height: 56,
    borderRadius: Radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.one,
  },
  body: { textAlign: 'center', maxWidth: 280 },
});
