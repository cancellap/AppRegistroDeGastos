/**
 * Bloqueio com digital (Card 13): quando pedir a digital de novo.
 * Função pura, testada sem aparelho.
 */

/**
 * Tempo fora do app que não pede a digital de novo. Cobre ir ao seletor de
 * arquivo do importar, ao compartilhar do backup e ao calendário.
 */
export const LOCK_GRACE_MS = 60_000;

/** Ao voltar do segundo plano: pede a digital se ficou fora 1 minuto ou mais. */
export function shouldLockOnReturn(
  enabled: boolean,
  backgroundAt: number | null,
  now: number,
): boolean {
  return enabled && backgroundAt !== null && now - backgroundAt >= LOCK_GRACE_MS;
}
