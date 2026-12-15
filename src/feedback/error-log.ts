import { create } from 'zustand';

/**
 * Registro dos erros reais do app. As telas mostram uma mensagem amigável
 * ("Não foi possível…"), mas o motivo de verdade vem para cá: aparece no
 * terminal do Expo (como aviso) e na tela Planilha e backup, de onde dá para compartilhar.
 *
 * Fica só na memória, então some ao fechar o app.
 */

export type ErrorEntry = {
  id: number;
  /** Data e hora locais, `AAAA-MM-DD HH:MM:SS`. */
  at: string;
  /** Onde aconteceu, em palavras (ex.: "Mês: carregar"). */
  where: string;
  message: string;
};

const MAX_ENTRIES = 20;

type ErrorLogState = { entries: ErrorEntry[] };

export const useErrorLogStore = create<ErrorLogState>(() => ({ entries: [] }));

let nextId = 1;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function timestamp(now: Date): string {
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ` +
    `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  );
}

/** Texto do erro, seja ele um Error, um texto solto ou outra coisa. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

/** Guarda o erro real (e o mostra no terminal) sem interromper a tela. */
export function reportError(where: string, error: unknown): void {
  // Aviso (não erro) para o Expo Go não abrir a tela vermelha por algo que a
  // tela já tratou. Nos testes o terminal ficaria cheio de erros esperados.
  if (process.env.NODE_ENV !== 'test') console.warn(`[${where}]`, error);
  const entry: ErrorEntry = {
    id: nextId++,
    at: timestamp(new Date()),
    where,
    message: errorMessage(error),
  };
  useErrorLogStore.setState((state) => ({
    entries: [entry, ...state.entries].slice(0, MAX_ENTRIES),
  }));
}

export function clearErrorLog(): void {
  useErrorLogStore.setState({ entries: [] });
}

/** Texto para compartilhar (mandar no chat para diagnóstico). */
export function formatErrorLog(entries: readonly ErrorEntry[]): string {
  return entries.map((entry) => `${entry.at} · ${entry.where}\n${entry.message}`).join('\n\n');
}
