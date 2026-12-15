import * as LocalAuthentication from 'expo-local-authentication';

/** Digital (Card 13). Na web não existe: ver biometrics.web.ts. */
export const biometricsSupported = true;

export type BiometricStatus = 'ok' | 'no-hardware' | 'not-enrolled';

export async function getBiometricStatus(): Promise<BiometricStatus> {
  if (!(await LocalAuthentication.hasHardwareAsync())) return 'no-hardware';
  if (!(await LocalAuthentication.isEnrolledAsync())) return 'not-enrolled';
  return 'ok';
}

/**
 * Pede a digital. O PIN, padrão ou senha do celular sempre ficam como
 * alternativa, para ninguém ficar trancado fora do app.
 */
export async function authenticate(promptMessage: string): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: 'Cancelar',
    disableDeviceFallback: false,
  });
  return result.success;
}
