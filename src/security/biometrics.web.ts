/** Na web não há digital: o bloqueio não existe e a opção não aparece. */
export const biometricsSupported = false;

export type BiometricStatus = 'ok' | 'no-hardware' | 'not-enrolled';

export async function getBiometricStatus(): Promise<BiometricStatus> {
  return 'no-hardware';
}

export async function authenticate(_promptMessage: string): Promise<boolean> {
  return true;
}
