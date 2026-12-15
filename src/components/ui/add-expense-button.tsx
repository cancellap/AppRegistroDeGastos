import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Botão flutuante "Novo gasto", no canto inferior direito das abas. Com
 * `month`, o lançamento começa naquele mês (ex.: vendo um mês passado).
 */
export function AddExpenseButton({ month }: { month?: string } = {}) {
  const router = useRouter();
  const colors = useTheme();
  return (
    <Pressable
      onPress={() =>
        router.push(
          (month ? { pathname: '/lancamento', params: { month } } : '/lancamento') as never,
        )
      }
      accessibilityRole="button"
      accessibilityLabel="Adicionar gasto"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.primary },
        pressed && styles.pressed,
      ]}
    >
      <AppIcon
        name={{ ios: 'plus', android: 'add', web: 'add' }}
        color={colors.onPrimary}
        size={20}
      />
      <ThemedText type="defaultSemiBold" style={{ color: colors.onPrimary }}>
        Novo gasto
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: 20,
    bottom: Spacing.three,
    height: 56,
    paddingHorizontal: Spacing.four - 2,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
});
