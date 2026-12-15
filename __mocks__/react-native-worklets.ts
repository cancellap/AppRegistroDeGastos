export const scheduleOnRN = (callback: (...args: unknown[]) => void, ...args: unknown[]) =>
  callback(...args);
