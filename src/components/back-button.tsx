import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/**
 * Voltar visível nas telas empilhadas (o Stack não mostra cabeçalho). Sem
 * histórico, como ao abrir um link direto na web, volta para a aba Mês.
 */
export function BackButton({ label = 'Voltar' }: { label?: string }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <ThemedText themeColor="textSecondary" style={styles.chevron}>‹</ThemedText>
      <ThemedText themeColor="textSecondary">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingRight: Spacing.two,
    marginLeft: -Spacing.one,
  },
  chevron: { fontSize: 28, lineHeight: 32 },
  pressed: { opacity: 0.6 },
});
