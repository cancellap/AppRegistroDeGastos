import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { ScreenPadding, Spacing } from '@/constants/theme';
import { reportError } from '@/feedback/error-log';
import { useTheme } from '@/hooks/use-theme';

/**
 * Tela mostrada quando uma tela quebra ao desenhar (em vez da tela branca).
 * O motivo real vai para o registro de erros, visível em Planilha e backup.
 *
 * Uso numa rota do Expo Router: `export { ScreenError as ErrorBoundary }`.
 */
export function ScreenError({ error, retry }: ErrorBoundaryProps) {
  const colors = useTheme();

  useEffect(() => {
    reportError('Tela quebrou', error);
  }, [error]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content} accessibilityRole="alert">
        <ThemedText type="subtitle">Algo deu errado nesta tela</ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.message}>
          Seus dados continuam salvos. Tente abrir de novo; se repetir, o motivo aparece em Planilha
          e backup, na parte de Diagnóstico.
        </ThemedText>
        <Button label="Tentar de novo" variant="primary" large onPress={() => void retry()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: ScreenPadding, gap: Spacing.three },
  message: { marginBottom: Spacing.two },
});
