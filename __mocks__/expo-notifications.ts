/** Notificações não existem no Jest: guarda os agendamentos em memória. */
type Scheduled = { identifier: string; content: unknown; trigger: unknown };

let scheduled: Scheduled[] = [];
let granted = true;

export const SchedulableTriggerInputTypes = { DAILY: 'daily', DATE: 'date' } as const;
export const AndroidImportance = { DEFAULT: 3 } as const;

export const setNotificationHandler = jest.fn();
export const setNotificationChannelAsync = jest.fn(async () => null);
export const getPermissionsAsync = jest.fn(async () => ({ granted }));
export const requestPermissionsAsync = jest.fn(async () => ({ granted }));
export const getAllScheduledNotificationsAsync = jest.fn(async () => scheduled);
export const scheduleNotificationAsync = jest.fn(
  async (request: {
    identifier: string;
    content: unknown;
    trigger: { type?: string; hour?: number; minute?: number; date?: Date };
  }) => {
    const trigger =
      request.trigger.type === 'date'
        ? { type: 'date', date: request.trigger.date }
        : { type: 'daily', hour: request.trigger.hour, minute: request.trigger.minute };
    scheduled = [
      ...scheduled.filter((item) => item.identifier !== request.identifier),
      { identifier: request.identifier, content: request.content, trigger },
    ];
    return request.identifier;
  },
);
export const cancelScheduledNotificationAsync = jest.fn(async (identifier: string) => {
  scheduled = scheduled.filter((item) => item.identifier !== identifier);
});
export const useLastNotificationResponse = jest.fn(() => null);

/** Só para testes: zera os agendamentos e define a permissão. */
export function __reset(options: { granted?: boolean } = {}) {
  scheduled = [];
  granted = options.granted ?? true;
}
