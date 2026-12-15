/// <reference types="node" />
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState, type AppStateStatus } from 'react-native';

import { getOrCreateMonth } from '@/../src/db/months';
import { getQuickLaunchData } from '@/../src/db/quick-launch';
import { initializeDatabase } from '@/../src/db/schema';
import { getFlag, setFlag, SETTINGS } from '@/../src/db/settings';
import { LOCK_GRACE_MS, shouldLockOnReturn } from '@/../src/domain/app-lock';
import { changeAppLock, prepareRestoredSettings } from '@/../src/security/app-lock';
import { authenticate, getBiometricStatus } from '@/../src/security/biometrics';
import { useAppLockStore } from '@/../src/stores/app-lock';
import { AppLockGate } from '@/components/app-lock-gate';

jest.mock('@/../src/security/biometrics', () => ({
  biometricsSupported: true,
  getBiometricStatus: jest.fn(async () => 'ok'),
  authenticate: jest.fn(async () => true),
}));

const mockStatus = getBiometricStatus as jest.Mock;
const mockAuthenticate = authenticate as jest.Mock;

function memoryDatabase() {
  const connection = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => {
      connection.exec(sql);
    },
    getAllAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).all(...values),
    getFirstAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).get(...values) ?? null,
    runAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).run(...values),
    withTransactionAsync: async (task: () => Promise<void>) => {
      connection.exec('BEGIN');
      try {
        await task();
        connection.exec('COMMIT');
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  return { connection, db };
}

beforeEach(() => {
  mockStatus.mockReset().mockResolvedValue('ok');
  mockAuthenticate.mockReset().mockResolvedValue(true);
  useAppLockStore.setState({ enabled: false, locked: false });
});

describe('quando pedir a digital', () => {
  it('só depois de 1 minuto fora, com o bloqueio ligado', () => {
    expect(shouldLockOnReturn(true, 1000, 1000 + 10_000)).toBe(false);
    expect(shouldLockOnReturn(true, 1000, 1000 + LOCK_GRACE_MS)).toBe(true);
    expect(shouldLockOnReturn(true, 1000, 1000 + 2 * 60_000)).toBe(true);
    expect(shouldLockOnReturn(false, 1000, 1000 + 2 * 60_000)).toBe(false);
    expect(shouldLockOnReturn(true, null, 5_000_000)).toBe(false);
  });

  it('desligar o bloqueio também destrava', () => {
    useAppLockStore.getState().start(true);
    expect(useAppLockStore.getState().locked).toBe(true);
    useAppLockStore.getState().setEnabled(false);
    expect(useAppLockStore.getState()).toMatchObject({ enabled: false, locked: false });
    useAppLockStore.getState().lock();
    expect(useAppLockStore.getState().locked).toBe(false);
  });
});

describe('ligar e desligar o bloqueio', () => {
  let connection: DatabaseSync;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    ({ connection, db } = memoryDatabase());
    await initializeDatabase(db);
  });
  afterEach(() => connection.close());

  it('sem digital cadastrada não liga', async () => {
    mockStatus.mockResolvedValue('not-enrolled');
    expect(await changeAppLock(db, true)).toBe('not-enrolled');
    expect(mockAuthenticate).not.toHaveBeenCalled();
    expect(await getFlag(db, SETTINGS.appLockEnabled)).toBe(false);
  });

  it('liga e desliga pedindo a digital; cancelar não muda nada', async () => {
    expect(await changeAppLock(db, true)).toBe('ok');
    expect(await getFlag(db, SETTINGS.appLockEnabled)).toBe(true);
    expect(useAppLockStore.getState().enabled).toBe(true);

    mockAuthenticate.mockResolvedValue(false);
    expect(await changeAppLock(db, false)).toBe('cancelled');
    expect(await getFlag(db, SETTINGS.appLockEnabled)).toBe(true);

    mockAuthenticate.mockResolvedValue(true);
    expect(await changeAppLock(db, false)).toBe('ok');
    expect(await getFlag(db, SETTINGS.appLockEnabled)).toBe(false);
    expect(mockAuthenticate).toHaveBeenLastCalledWith('Confirme para desligar o bloqueio');
  });

  it('com o bloqueio ligado o widget não mostra valor', async () => {
    await getOrCreateMonth(db, '2026-12');
    await setFlag(db, SETTINGS.widgetShowsFreeToSpend, true);
    expect((await getQuickLaunchData(db, '2026-12-15')).freeToSpendCents).not.toBeNull();
    await setFlag(db, SETTINGS.appLockEnabled, true);
    expect((await getQuickLaunchData(db, '2026-12-15')).freeToSpendCents).toBeNull();
  });

  it('backup só volta com bloqueio ligado se o celular tiver digital', async () => {
    const settings = { [SETTINGS.appLockEnabled]: '1', other: 'x' };
    expect(await prepareRestoredSettings(settings)).toEqual(settings);
    mockStatus.mockResolvedValue('not-enrolled');
    expect(await prepareRestoredSettings(settings)).toEqual({
      [SETTINGS.appLockEnabled]: '0',
      other: 'x',
    });
    expect(await prepareRestoredSettings(undefined)).toBeUndefined();
  });
});

describe('tela de bloqueio', () => {
  let listener: ((state: AppStateStatus) => void) | null = null;

  beforeEach(() => {
    listener = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listener = handler as (state: AppStateStatus) => void;
      return { remove: jest.fn() } as never;
    });
  });
  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('não aparece com o bloqueio desligado', async () => {
    const screen = await render(<AppLockGate />);
    expect(screen.queryByText('Gastos bloqueados')).toBeNull();
  });

  it('ao abrir bloqueado, pede a digital sozinho e some ao confirmar', async () => {
    mockAuthenticate.mockResolvedValue(false);
    useAppLockStore.getState().start(true);
    const screen = await render(<AppLockGate />);
    expect(screen.getByText('Gastos bloqueados')).toBeTruthy();
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    // Cancelou: continua bloqueado, com o botão para tentar de novo.
    expect(screen.getByText('Desbloquear')).toBeTruthy();

    mockAuthenticate.mockResolvedValue(true);
    await act(async () => {
      await fireEvent.press(screen.getByText('Desbloquear'));
    });
    await waitFor(() => expect(screen.queryByText('Gastos bloqueados')).toBeNull());
  });

  it('volta a bloquear só depois de 1 minuto fora', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 15, 10, 0), advanceTimers: true });
    useAppLockStore.setState({ enabled: true, locked: false });
    const screen = await render(<AppLockGate />);
    expect(screen.queryByText('Gastos bloqueados')).toBeNull();

    // Fora por 10 segundos (seletor de arquivo): cobre enquanto está fora, não bloqueia.
    await act(async () => listener?.('background'));
    expect(screen.getByText('Gastos bloqueados')).toBeTruthy();
    jest.setSystemTime(new Date(2026, 11, 15, 10, 0, 10));
    await act(async () => listener?.('active'));
    expect(screen.queryByText('Gastos bloqueados')).toBeNull();
    expect(useAppLockStore.getState().locked).toBe(false);
    expect(mockAuthenticate).not.toHaveBeenCalled();

    // Fora por 2 minutos: bloqueia e pede a digital.
    await act(async () => listener?.('background'));
    jest.setSystemTime(new Date(2026, 11, 15, 10, 2, 10));
    await act(async () => listener?.('active'));
    // Bloqueou e pediu a digital sozinho (o teste confirma na hora).
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Gastos bloqueados')).toBeNull());
  });
});
