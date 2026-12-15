import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus, StyleSheet, View } from 'react-native';

import { shouldLockOnReturn } from '@/../src/domain/app-lock';
import { reportError } from '@/../src/feedback/error-log';
import { authenticate, biometricsSupported } from '@/../src/security/biometrics';
import { useAppLockStore } from '@/../src/stores/app-lock';
import { AppIcon } from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Bloqueio com digital (Card 13). Fica por cima de tudo: com o app
 * bloqueado, nenhuma tela aparece por trás. Atalhos, widget e notificações
 * navegam por baixo, então depois de desbloquear a pessoa já está no destino.
 * Com o bloqueio ligado, também cobre o app enquanto ele não está ativo
 * (melhor esforço para a tela de apps recentes).
 */
export function AppLockGate() {
  const colors = useTheme();
  const enabled = useAppLockStore((state) => state.enabled);
  const locked = useAppLockStore((state) => state.locked);
  const [appState, setAppState] = useState<AppStateStatus>(
    () => (AppState.currentState ?? 'active') as AppStateStatus,
  );
  const [busy, setBusy] = useState(false);
  const backgroundAt = useRef<number | null>(null);
  const prompting = useRef(false);
  const autoPrompted = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setAppState(next);
      if (next === 'background') {
        backgroundAt.current ??= Date.now();
      } else if (next === 'active') {
        const { enabled: on, lock } = useAppLockStore.getState();
        // O PIN do celular abre por cima do app e volta em segundos: não conta.
        if (!prompting.current && shouldLockOnReturn(on, backgroundAt.current, Date.now())) lock();
        backgroundAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    setBusy(true);
    try {
      if (await authenticate('Desbloquear seus gastos')) useAppLockStore.getState().unlock();
    } catch (error) {
      reportError('Bloqueio: pedir digital', error);
    } finally {
      prompting.current = false;
      setBusy(false);
    }
  }, []);

  // Pede a digital sozinho uma vez por bloqueio; se cancelar, fica o botão.
  useEffect(() => {
    if (!locked) {
      autoPrompted.current = false;
      return;
    }
    if (appState === 'background' || appState === 'inactive' || autoPrompted.current) return;
    autoPrompted.current = true;
    void unlock();
  }, [locked, appState, unlock]);

  if (!biometricsSupported || !enabled) return null;
  const away = appState === 'background' || appState === 'inactive';
  const covering = locked || away;
  if (!covering) return null;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.container, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
    >
      <View style={[styles.badge, { backgroundColor: colors.accent }]}>
        <AppIcon
          name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
          color={colors.onAccent}
          size={36}
        />
      </View>
      <ThemedText type="subtitle" style={styles.center}>
        Gastos bloqueados
      </ThemedText>
      {locked ? (
        <>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            Use sua digital ou o PIN do celular para ver.
          </ThemedText>
          <Button
            label="Desbloquear"
            variant="accent"
            large
            loading={busy}
            disabled={busy}
            icon={{ ios: 'touchid', android: 'fingerprint', web: 'fingerprint' }}
            onPress={() => void unlock()}
            style={styles.button}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: ScreenPadding,
  },
  badge: {
    width: 88,
    height: 88,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  center: { textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: Spacing.three },
});
