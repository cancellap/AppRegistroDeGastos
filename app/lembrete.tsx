import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  disableReminder,
  getReminder,
  reminderSupported,
  setReminder,
} from '@/../src/notifications/reminder';
import {
  DEFAULT_SUMMARY_HOUR,
  getSummarySettings,
  setSummarySettings,
  type SummarySettings,
} from '@/../src/notifications/monthly-summary';
import { formatTime, type ReminderTime } from '@/../src/notifications/time';
import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Card } from '@/components/ui/card';
import { SwitchTrack } from '@/components/ui/switch-track';
import { MaxContentWidth, MinTouch, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { reportError } from '@/../src/feedback/error-log';

const HOURS = [19, 20, 21, 22, 23];
const MINUTES = [0, 30];
const DEFAULT_TIME: ReminderTime = { hour: 21, minute: 0 };
/** Horários do resumo do mês (Card 12). */
const SUMMARY_HOURS = [8, 9, 10, 12, 18];

export default function ReminderScreen() {
  const db = useSQLiteContext();
  const colors = useTheme();
  const [summary, setSummary] = useState<SummarySettings>({
    enabled: true,
    hour: DEFAULT_SUMMARY_HOUR,
  });
  const [time, setTime] = useState<ReminderTime>(DEFAULT_TIME);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getSummarySettings(db)
        .then((current) => {
          if (active) setSummary(current);
        })
        .catch((cause) => reportError('Resumo do mês: carregar', cause));
      void getReminder()
        .then((current) => {
          if (!active) return;
          setEnabled(current !== null);
          if (current) setTime(current);
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [db]),
  );

  async function applySummary(next: SummarySettings) {
    setBusy(true);
    setError('');
    try {
      const granted = await setSummarySettings(db, next);
      if (!granted) {
        setSummary({ ...next, enabled: false });
        setError('Sem permissão para notificações. Libere nas configurações do celular.');
        return;
      }
      setSummary(next);
    } catch (cause) {
      reportError('Resumo do mês: salvar', cause);
      setError('Não foi possível salvar o resumo do mês. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function apply(nextEnabled: boolean, nextTime: ReminderTime) {
    setBusy(true);
    setError('');
    try {
      if (nextEnabled) {
        const granted = await setReminder(nextTime);
        if (!granted) {
          setEnabled(false);
          setError('Sem permissão para notificações. Libere nas configurações do celular.');
          return;
        }
      } else {
        await disableReminder();
      }
      setEnabled(nextEnabled);
      setTime(nextTime);
    } catch (cause) {
      reportError('Lembrete: salvar', cause);
      setError('Não foi possível salvar o lembrete. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function chip(label: string, selected: boolean, onPress: () => void, a11y: string) {
    return (
      <Pressable
        key={label}
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityState={{ selected, disabled: busy }}
        style={({ pressed }) => [
          styles.chip,
          { backgroundColor: selected ? colors.accent : colors.background },
          pressed && styles.pressed,
        ]}
      >
        <ThemedText type="smallBold" style={selected ? { color: colors.onAccent } : undefined}>
          {label}
        </ThemedText>
      </Pressable>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleBlock}>
            <ThemedText type="title">Lembretes</ThemedText>
            <ThemedText themeColor="textSecondary">
              Uma notificação à noite para anotar os gastos do dia e o resumo de cada mês.
            </ThemedText>
          </View>

          {!reminderSupported ? (
            <Card>
              <ThemedText themeColor="textSecondary">
                O lembrete funciona no app do celular. No navegador não dá para agendar
                notificações.
              </ThemedText>
            </Card>
          ) : loading ? (
            <ActivityIndicator accessibilityLabel="Carregando lembrete" color={colors.text} />
          ) : (
            <Card style={styles.card}>
              <Pressable
                onPress={() => void apply(!enabled, time)}
                disabled={busy}
                accessibilityRole="switch"
                accessibilityLabel="Lembrete diário"
                accessibilityState={{ checked: enabled, disabled: busy }}
                style={styles.switchRow}
              >
                <View style={styles.switchText}>
                  <ThemedText type="defaultSemiBold">Lembrar todo dia</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {enabled ? `Às ${formatTime(time)}` : 'Desligado'}
                  </ThemedText>
                </View>
                <SwitchTrack on={enabled} />
              </Pressable>

              {enabled ? (
                <View style={styles.times}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Horário
                  </ThemedText>
                  <View style={styles.chips}>
                    {HOURS.map((hour) =>
                      chip(
                        `${hour}h`,
                        time.hour === hour,
                        () => void apply(true, { ...time, hour }),
                        `Lembrar às ${hour} horas`,
                      ),
                    )}
                  </View>
                  <View style={styles.chips}>
                    {MINUTES.map((minute) =>
                      chip(
                        `:${String(minute).padStart(2, '0')}`,
                        time.minute === minute,
                        () => void apply(true, { ...time, minute }),
                        minute === 0 ? 'Na hora cheia' : 'E meia',
                      ),
                    )}
                  </View>
                </View>
              ) : null}
            </Card>
          )}

          {reminderSupported && !loading ? (
            <Card style={styles.card}>
              <Pressable
                onPress={() => void applySummary({ ...summary, enabled: !summary.enabled })}
                disabled={busy}
                accessibilityRole="switch"
                accessibilityLabel="Resumo do mês"
                accessibilityState={{ checked: summary.enabled, disabled: busy }}
                style={styles.switchRow}
              >
                <View style={styles.switchText}>
                  <ThemedText type="defaultSemiBold">Resumo do mês</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {summary.enabled
                      ? `No 5º dia útil de cada mês, às ${formatTime({ hour: summary.hour, minute: 0 })}`
                      : 'Desligado'}
                  </ThemedText>
                </View>
                <SwitchTrack on={summary.enabled} />
              </Pressable>
              <ThemedText type="small" themeColor="textSecondary">
                Quanto você gastou no mês anterior, a comparação com o mês antes dele e a categoria
                que mais cresceu. Dia útil é de segunda a sexta, sem os feriados nacionais. Tocar
                abre o mês.
              </ThemedText>
              {summary.enabled ? (
                <View style={styles.times}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Horário
                  </ThemedText>
                  <View style={styles.chips}>
                    {SUMMARY_HOURS.map((hour) =>
                      chip(
                        `${hour}h`,
                        summary.hour === hour,
                        () => void applySummary({ enabled: true, hour }),
                        `Resumo às ${hour} horas`,
                      ),
                    )}
                  </View>
                </View>
              ) : null}
            </Card>
          ) : null}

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
  card: { gap: Spacing.three },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  switchText: { flex: 1, gap: 2 },
  times: { gap: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    minHeight: MinTouch,
    minWidth: 56,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
});
