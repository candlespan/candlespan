/**
 * Not one that no Date can hold, as nanoseconds: who writes it as a date would throw. Nine days less, because the clock of an
 * exchange asks for the week around it, and for the day after.
 */
export const isTime = (time: unknown): boolean =>
  Number.isFinite(time) && Math.abs(time as number) < 8.64e15 - 9 * 864e5;
