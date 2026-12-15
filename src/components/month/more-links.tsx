import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { NavLinkCard } from '@/components/ui/nav-link-card';
import { Spacing } from '@/constants/theme';
import { reportError } from '@/feedback/error-log';
import { getReminder, reminderSupported } from '@/notifications/reminder';
import { formatTime } from '@/notifications/time';
import { useAppLockStore } from '@/stores/app-lock';

/** Horário do lembrete diário ("21:00"), relido sempre que a tela ganha foco. */
function useReminderLabel(): string | null {
  const [reminder, setReminder] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getReminder()
        .then((time) => {
          if (active) setReminder(time ? formatTime(time) : null);
        })
        .catch((cause) => reportError('Mês: ler lembrete', cause));
      return () => {
        active = false;
      };
    }, []),
  );
  return reminder;
}

/** Links do fim da aba Mês: lembretes, segurança, widget e planilha. */
export function MoreLinks() {
  const router = useRouter();
  const reminder = useReminderLabel();
  const lockEnabled = useAppLockStore((state) => state.enabled);
  const open = (href: string) => router.push(href as Href);

  return (
    <View style={styles.links}>
      {reminderSupported ? (
        <NavLinkCard
          icon={{ ios: 'bell', android: 'notifications', web: 'notifications' }}
          title="Lembretes"
          subtitle={
            reminder ? `Todo dia às ${reminder} e resumo do mês` : 'Lembrete diário e resumo do mês'
          }
          accessibilityLabel={
            reminder ? `Lembrete diário às ${reminder}` : 'Lembrete diário desligado'
          }
          onPress={() => open('/lembrete')}
        />
      ) : null}
      {Platform.OS !== 'web' ? (
        <NavLinkCard
          icon={{ ios: 'lock', android: 'lock', web: 'lock' }}
          title="Segurança"
          subtitle={lockEnabled ? 'Bloqueio com digital ligado' : 'Bloqueio com digital desligado'}
          accessibilityLabel={
            lockEnabled
              ? 'Segurança. Bloqueio com digital ligado'
              : 'Segurança. Bloqueio com digital desligado'
          }
          onPress={() => open('/seguranca')}
        />
      ) : null}
      {Platform.OS === 'android' ? (
        <NavLinkCard
          icon={{ ios: 'square.grid.2x2', android: 'widgets', web: 'widgets' }}
          title="Widget e atalhos"
          subtitle="Novo gasto direto da tela inicial"
          accessibilityLabel="Widget e atalhos"
          onPress={() => open('/widget')}
        />
      ) : null}
      <NavLinkCard
        icon={{ ios: 'square.and.arrow.down', android: 'upload_file', web: 'upload_file' }}
        title="Planilha e backup"
        subtitle="Importar da planilha e guardar uma cópia"
        accessibilityLabel="Importar da planilha e fazer backup"
        onPress={() => open('/dados')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  links: { marginTop: Spacing.four, gap: Spacing.three - Spacing.one },
});
