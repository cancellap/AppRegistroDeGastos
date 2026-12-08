import { useRouter } from 'expo-router';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function InvestmentsScreen() {
  const router = useRouter();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <ThemedText type="title" style={styles.title}>Investimentos</ThemedText>
        <ThemedText themeColor="textSecondary">Em breve.</ThemedText>
      </SafeAreaView>
      <Pressable
        onPress={() => router.push('/lancamento' as never)}
        accessibilityRole="button"
        accessibilityLabel="Adicionar gasto"
        style={[styles.addButton, { backgroundColor: colors.text }]}
      >
        <ThemedText style={[styles.addButtonText, { color: colors.background }]}>+</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.four, gap: Spacing.two },
  title: { fontSize: 34, lineHeight: 40 },
  addButton: {
    position: 'absolute',
    right: Spacing.four,
    bottom: Platform.OS === 'web' ? 96 : Spacing.three,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  addButtonText: { fontSize: 36, lineHeight: 42, fontWeight: '400' },
});
