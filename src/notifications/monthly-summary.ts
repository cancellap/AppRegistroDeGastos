import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { getMonthlySummaryInput } from '../db/monthly-summary';
import { getFlag, getSetting, setFlag, setSetting, SETTINGS } from '../db/settings';
import { nthBusinessDay } from '../domain/business-days';
import { localDateString } from '../domain/date';
import {
  buildMonthlySummary,
  pendingSummary,
  planSummaryNotifications,
} from '../domain/monthly-summary';
import { reportError } from '../feedback/error-log';

/**
 * Resumo do mês (Card 12): notificação local no 5º dia útil com os números
 * do mês anterior. O texto é fixado ao agendar, então o app reagenda ao abrir
 * e ao sair: o mês que ainda não acabou leva um texto genérico, trocado pelos
 * números na primeira abertura depois da virada.
 */

const ID_PREFIX = 'resumo-';
const CHANNEL_ID = 'lembretes';
export const DEFAULT_SUMMARY_HOUR = 9;

export type SummarySettings = { enabled: boolean; hour: number };

export async function getSummarySettings(db: SQLiteDatabase): Promise<SummarySettings> {
  const enabled = await getFlag(db, SETTINGS.monthlySummaryEnabled, true);
  const stored = await getSetting(db, SETTINGS.monthlySummaryHour);
  const raw = Number(stored);
  const hour =
    stored !== null && Number.isInteger(raw) && raw >= 0 && raw <= 23 ? raw : DEFAULT_SUMMARY_HOUR;
  return { enabled, hour };
}

async function cancelAll(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const item of scheduled) {
    if (item.identifier.startsWith(ID_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  }
}

/**
 * Reagenda as próximas 3 notificações. Nunca pede permissão (isso só ao
 * ligar na tela de Lembretes): sem permissão, só não agenda. Devolve quantas
 * agendou.
 */
export async function syncMonthlySummary(
  db: SQLiteDatabase,
  now: Date = new Date(),
): Promise<number> {
  const settings = await getSummarySettings(db);
  await cancelAll();
  if (!settings.enabled) return 0;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 0;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Lembretes',
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const planned = planSummaryNotifications(
    localDateString(now),
    now.getHours(),
    now.getMinutes(),
    settings.hour,
    nthBusinessDay,
  );
  for (const item of planned) {
    const text = item.closed
      ? buildMonthlySummary(await getMonthlySummaryInput(db, item.month))
      : pendingSummary(item.month);
    const [year, month, day] = item.date.split('-').map(Number);
    await Notifications.scheduleNotificationAsync({
      identifier: `${ID_PREFIX}${item.month}`,
      content: { ...text, data: { url: '/', month: item.month } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(year, month - 1, day, settings.hour, 0, 0),
        channelId: CHANNEL_ID,
      },
    });
  }
  return planned.length;
}

/** Mesma conta, sem erro escapar: para chamar ao abrir e ao sair do app. */
export async function syncMonthlySummarySafely(db: SQLiteDatabase): Promise<void> {
  try {
    await syncMonthlySummary(db);
  } catch (error) {
    reportError('Resumo do mês: agendar', error);
  }
}

/**
 * Liga, desliga ou muda a hora (tela de Lembretes). Ao ligar, pede a
 * permissão; devolve false se ela for negada.
 */
export async function setSummarySettings(
  db: SQLiteDatabase,
  next: SummarySettings,
): Promise<boolean> {
  if (next.enabled) {
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return false;
  }
  await setFlag(db, SETTINGS.monthlySummaryEnabled, next.enabled);
  await setSetting(db, SETTINGS.monthlySummaryHour, String(next.hour));
  await syncMonthlySummary(db);
  return true;
}

/** Tocar no resumo abre a aba Mês no mês resumido. */
export function useMonthlySummaryTap(open: (month: string) => boolean): void {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<number | null>(null);
  const request = response?.notification.request;
  const month = request?.identifier.startsWith(ID_PREFIX)
    ? request.identifier.slice(ID_PREFIX.length)
    : null;
  const tappedAt = month ? (response?.notification.date ?? null) : null;
  useEffect(() => {
    if (month === null || tappedAt === null || handled.current === tappedAt) return;
    if (open(month)) handled.current = tappedAt;
  }, [month, tappedAt, open]);
}
