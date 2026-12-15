/**
 * Cola com módulos nativos (atalhos, widget, lembrete e digital). No Jest os
 * módulos nativos são falsos: aqui o que se confere é que o app chama cada um
 * do jeito certo e que nenhuma falha deles derruba o app.
 */
import { act, render } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

import { clearErrorLog } from '@/feedback/error-log';

const mockQuickActions = {
  __esModule: true,
  initial: undefined as { params?: { href?: unknown } } | undefined,
  setItems: jest.fn(async () => undefined),
  listeners: [] as ((action: { params?: { href?: unknown } }) => void)[],
  addListener: jest.fn((listener: (action: { params?: { href?: unknown } }) => void) => {
    mockQuickActions.listeners.push(listener);
    return { remove: jest.fn() };
  }),
};
jest.mock('expo-quick-actions', () => mockQuickActions);

const mockWidget = {
  requestWidgetUpdate: jest.fn(async () => undefined),
  requestPinWidget: jest.fn(async () => true),
};
jest.mock('react-native-android-widget', () => mockWidget);

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone' },
  ExecutionEnvironment: { StoreClient: 'storeClient', Standalone: 'standalone' },
}));

const mockQuickLaunchData = jest.fn();
jest.mock('@/db/quick-launch', () => ({
  getQuickLaunchData: (...args: unknown[]) => mockQuickLaunchData(...args),
}));

const mockAuth = {
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  authenticateAsync: jest.fn(async () => ({ success: true })),
};
jest.mock('expo-local-authentication', () => mockAuth);

const db = {} as SQLiteDatabase;

/** Carrega o módulo de atalhos como se estivesse no APK de Android. */
function loadQuickLaunchOnAndroid() {
  let loaded:
    | {
        quickLaunch: typeof import('@/quick-launch');
        errorLog: typeof import('@/feedback/error-log');
      }
    | undefined;
  jest.isolateModules(() => {
    const { Platform } = require('react-native') as typeof import('react-native');
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    loaded = {
      quickLaunch: require('@/quick-launch') as typeof import('@/quick-launch'),
      errorLog: require('@/feedback/error-log') as typeof import('@/feedback/error-log'),
    };
  });
  return loaded!;
}

beforeEach(() => {
  jest.clearAllMocks();
  clearErrorLog();
  mockQuickActions.initial = undefined;
  mockQuickActions.listeners = [];
});

describe('atalhos do ícone e widget', () => {
  it('atualiza os atalhos e desenha o widget claro e escuro', async () => {
    mockQuickLaunchData.mockResolvedValue({
      categories: [{ id: 3, name: 'Mercado', icon: 'cart', color: '#AABBCC' }],
      freeToSpendCents: 12345,
    });
    const { quickLaunch } = loadQuickLaunchOnAndroid();
    expect(quickLaunch.quickLaunchSupported).toBe(true);

    await quickLaunch.refreshQuickLaunch(db);

    expect(mockQuickActions.setItems).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'novo-gasto' }),
      expect.objectContaining({ id: 'categoria-3', title: 'Mercado' }),
    ]);
    const [{ widgetName, renderWidget }] = mockWidget.requestWidgetUpdate.mock
      .calls[0] as unknown as [
      { widgetName: string; renderWidget: () => { light: unknown; dark: unknown } },
    ];
    expect(widgetName).toBeTruthy();
    expect(renderWidget()).toEqual({ light: expect.anything(), dark: expect.anything() });
  });

  it('uma falha ao atualizar vai para o Diagnóstico, sem derrubar o app', async () => {
    mockQuickLaunchData.mockRejectedValue(new Error('database is locked'));
    const { quickLaunch, errorLog } = loadQuickLaunchOnAndroid();

    await expect(quickLaunch.refreshQuickLaunch(db)).resolves.toBeUndefined();

    expect(errorLog.useErrorLogStore.getState().entries[0]).toMatchObject({
      where: 'Atalhos e widget: atualizar',
      message: 'database is locked',
    });
  });

  it('fora do Android não faz nada', async () => {
    const quickLaunch = require('@/quick-launch') as typeof import('@/quick-launch');

    await quickLaunch.refreshQuickLaunch(db);

    expect(quickLaunch.quickLaunchSupported).toBe(false);
    expect(mockQuickLaunchData).not.toHaveBeenCalled();
    await expect(quickLaunch.pinQuickLaunchWidget()).resolves.toBe(false);
  });

  it('pede ao Android para fixar o widget', async () => {
    const { quickLaunch } = loadQuickLaunchOnAndroid();
    await expect(quickLaunch.pinQuickLaunchWidget()).resolves.toBe(true);
    expect(mockWidget.requestPinWidget).toHaveBeenCalled();
  });

  it('o atalho que abriu o app espera a navegação ficar pronta', async () => {
    const { useQuickActionTap } = require('@/quick-launch') as typeof import('@/quick-launch');
    mockQuickActions.initial = { params: { href: '/lancamento?categoria=3' } };
    const opened: string[] = [];
    function Probe({ ready }: { ready: boolean }) {
      useQuickActionTap((href) => {
        if (!ready) return false;
        opened.push(href);
        return true;
      });
      return null;
    }

    const screen = await render(<Probe ready={false} />);
    expect(opened).toEqual([]);
    await screen.rerender(<Probe ready />);
    expect(opened).toEqual(['/lancamento?categoria=3']);

    // Com o app aberto, tocar em outro atalho navega na hora.
    act(() => mockQuickActions.listeners.at(-1)?.({ params: { href: '/lancamento' } }));
    expect(opened).toEqual(['/lancamento?categoria=3', '/lancamento']);
  });
});

describe('lembrete diário', () => {
  const Notifications = require('expo-notifications') as typeof import('expo-notifications') & {
    __reset: (options?: { granted?: boolean }) => void;
  };
  const reminder = require('@/notifications/reminder') as typeof import('@/notifications/reminder');

  beforeEach(() => Notifications.__reset());

  it('agenda, lê o horário de volta e desliga', async () => {
    await expect(reminder.setReminder({ hour: 21, minute: 30 })).resolves.toBe(true);
    await expect(reminder.getReminder()).resolves.toEqual({ hour: 21, minute: 30 });

    await reminder.disableReminder();
    await expect(reminder.getReminder()).resolves.toBeNull();
  });

  it('sem permissão não agenda', async () => {
    Notifications.__reset({ granted: false });
    await expect(reminder.setReminder({ hour: 8, minute: 0 })).resolves.toBe(false);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('configura a exibição só uma vez', () => {
    reminder.configureNotifications();
    reminder.configureNotifications();
    expect(Notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
  });
});

describe('digital', () => {
  const biometrics = require('@/security/biometrics') as typeof import('@/security/biometrics');

  it('diz se o celular não tem leitor ou não tem digital cadastrada', async () => {
    mockAuth.hasHardwareAsync.mockResolvedValueOnce(false);
    await expect(biometrics.getBiometricStatus()).resolves.toBe('no-hardware');
    mockAuth.isEnrolledAsync.mockResolvedValueOnce(false);
    await expect(biometrics.getBiometricStatus()).resolves.toBe('not-enrolled');
    await expect(biometrics.getBiometricStatus()).resolves.toBe('ok');
  });

  it('sempre deixa o PIN do celular como alternativa', async () => {
    mockAuth.authenticateAsync.mockResolvedValueOnce({ success: false });
    await expect(biometrics.authenticate('Desbloquear')).resolves.toBe(false);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ disableDeviceFallback: false }),
    );
  });
});
