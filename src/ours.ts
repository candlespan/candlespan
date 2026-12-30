/**
 * Marks an object that only an entry point of ours makes. The chart calls such a one like its own code, so what a module
 * writes itself must not pass for it. Its value says which one it is, so that none passes for another. The same symbol in
 * every copy of the package.
 */
export const OURS = Symbol.for('candlespan');
