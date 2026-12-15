import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { reportError } from '@/../src/feedback/error-log';
import { showToast } from '@/../src/feedback/toast';
import { changeAppLock, type LockChange } from '@/../src/security/app-lock';
import { biometricsSupported } from '@/../src/security/biometrics';
import { useAppLockStore } from '@/../src/stores/app-lock';
import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Card } from '@/components/ui/card';
import { SwitchTrack } from '@/components/ui/switch-track';
import { MaxContentWidth, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const PROBLEMS: Record<Exclude<LockChange, 'ok'>, string> = {
  'no-hardware': 'Este celular não tem leitor de digital.',
  'not-enrolled':
    'Nenhuma digital cadastrada. Cadastre uma nas configurações do celular (Segurança › Digital) e tente de novo.',
  cancelled: 'A digital não foi confirmada. Nada mudou.',
};

/** Card 13: bloquear o app com a digital. */
export default function SecurityScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const enabled = useAppLockStore((state) => state.enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const result = await changeAppLock(db, !enabled);
      if (result === 'ok') {
        showToast({
          message: enabled ? 'Bloqueio desligado' : 'Bloqueio ligado',
          detail: enabled ? null : 'O app vai pedir a digital ao abrir.',
        });
      } else {
        setError(PROBLEMS[result]);
      }
    } catch (cause) {
      reportError('Segurança: bloqueio com digital', cause);
      setError('Não foi possível mudar o bloqueio. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleBlock}>
            <ThemedText type="title">Segurança</ThemedText>
            <ThemedText themeColor="textSecondary">
              Só quem desbloqueia o celular vê os seus gastos.
            </ThemedText>
          </View>

          {!biometricsSupported ? (
            <Card>
              <ThemedText themeColor="textSecondary">
                O bloqueio com digital é do app do celular. No navegador ele não existe.
              </ThemedText>
            </Card>
          ) : (
            <Card style={styles.card}>
              <Pressable
                onPress={() => void toggle()}
                disabled={busy}
                accessibilityRole="switch"
                accessibilityLabel="Bloquear com digital"
                accessibilityState={{ checked: enabled, disabled: busy }}
                style={styles.switchRow}
              >
                <View style={styles.switchText}>
                  <ThemedText type="defaultSemiBold">Bloquear com digital</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {enabled ? 'Ligado' : 'Desligado'}
                  </ThemedText>
                </View>
                <SwitchTrack on={enabled} />
              </Pressable>
              <ThemedText type="small" themeColor="textSecondary">
                Pede a digital ao abrir o app e ao voltar depois de 1 minuto fora dele. O PIN,
                padrão ou senha do celular também desbloqueiam. Com o bloqueio ligado, o widget não
                mostra valores.
              </ThemedText>
            </Card>
          )}

          {error ? (
            <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </ThemedText>
          ) : null}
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
  titleBlock: { gap: Spacing.one, marginTop: Spacing.two },
  card: { gap: Spacing.two },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  switchText: { flex: 1, gap: 2 },
});
