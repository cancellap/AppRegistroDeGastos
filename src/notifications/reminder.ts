import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import type { ReminderTime } from './time';

export type { ReminderTime };

/** Identificador fixo: agendar de novo substitui o lembrete anterior. */
const REMINDER_ID = 'lembrete-diario';
const CHANNEL_ID = 'lembretes';


export const reminderSupported = true;

export const REMINDER_CONTENT = {
  title: 'Anotou os gastos de hoje?',
  body: 'Leva poucos segundos. Toque para lançar.',
};

let configured = false;

/** Com o app aberto, o lembrete também aparece. Chame uma vez ao abrir o app. */
export function configureNotifications(): void {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

function readTime(trigger: unknown): ReminderTime | null {
  if (!trigger || typeof trigger !== 'object') return null;
  const value = trigger as {
    hour?: number;
    minute?: number;
    dateComponents?: { hour?: number; minute?: number };
  };
  const hour = value.hour ?? value.dateComponents?.hour;
  const minute = value.minute ?? value.dateComponents?.minute;
  return typeof hour === 'number' && typeof minute === 'number' ? { hour, minute } : null;
}

/** Horário do lembrete agendado, ou null se estiver desligado. */
export async function getReminder(): Promise<ReminderTime | null> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const reminder = scheduled.find((item) => item.identifier === REMINDER_ID);
  return reminder ? readTime(reminder.trigger) : null;
}

/** Agenda (ou reagenda) o lembrete diário. Retorna false sem permissão. */
export async function setReminder(time: ReminderTime): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Lembretes',
      // O resolvedor do eslint não enxerga enums reexportados pelo pacote.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => undefined);
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { ...REMINDER_CONTENT, data: { url: '/lancamento' } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: time.hour,
      minute: time.minute,
      channelId: CHANNEL_ID,
    },
  });
  return true;
}

export async function disableReminder(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
}

/**
 * Tocar no lembrete abre o "Novo gasto", com o app fechado ou aberto.
 * `open` devolve false enquanto o app ainda não pode navegar; tenta de novo
 * quando a função mudar.
 */
export function useReminderTap(open: () => boolean): void {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<number | null>(null);
  const isReminder = response?.notification.request.identifier === REMINDER_ID;
  const tappedAt = isReminder ? response.notification.date : null;
  useEffect(() => {
    if (tappedAt === null || handled.current === tappedAt) return;
    if (open()) handled.current = tappedAt;
  }, [tappedAt, open]);
}
