import type { SQLiteDatabase } from 'expo-sqlite';

import { getFlag, setFlag, SETTINGS } from '../db/settings';
import { refreshQuickLaunch } from '../quick-launch';
import { useAppLockStore } from '../stores/app-lock';
import { authenticate, getBiometricStatus, type BiometricStatus } from './biometrics';

export type LockChange = 'ok' | 'cancelled' | Exclude<BiometricStatus, 'ok'>;

/**
 * Liga ou desliga o bloqueio com digital (Card 13). As duas coisas pedem a
 * digital: ligar confirma que ela funciona; desligar impede que outra pessoa
 * desligue com o celular desbloqueado na mão.
 */
export async function changeAppLock(db: SQLiteDatabase, on: boolean): Promise<LockChange> {
  if (on) {
    const status = await getBiometricStatus();
    if (status !== 'ok') return status;
  }
  const confirmed = await authenticate(
    on ? 'Confirme para ligar o bloqueio' : 'Confirme para desligar o bloqueio',
  );
  if (!confirmed) return 'cancelled';
  await setFlag(db, SETTINGS.appLockEnabled, on);
  useAppLockStore.getState().setEnabled(on);
  // Com o bloqueio ligado o widget para de mostrar valores.
  await refreshQuickLaunch(db);
  return 'ok';
}

/**
 * Preferências vindas de um backup: o bloqueio só volta ligado se este
 * celular tiver digital cadastrada (senão a pessoa ficaria sem como ligar
 * de novo a mesma proteção, e o app pediria uma digital que não existe).
 */
export async function prepareRestoredSettings(
  settings: Record<string, string> | undefined,
): Promise<Record<string, string> | undefined> {
  if (!settings || settings[SETTINGS.appLockEnabled] !== '1') return settings;
  if ((await getBiometricStatus()) === 'ok') return settings;
  return { ...settings, [SETTINGS.appLockEnabled]: '0' };
}

/** Depois de restaurar um backup, a tela segue a preferência do banco. */
export async function reloadAppLock(db: SQLiteDatabase): Promise<void> {
  useAppLockStore.getState().setEnabled(await getFlag(db, SETTINGS.appLockEnabled));
}
