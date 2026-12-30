import { systemClock } from './clock.ts';
import { browserPage } from './scripts/browser-page.ts';
import { createScripts } from './scripts/create-scripts.ts';
import { openFrame } from './scripts/frame.ts';
import { tabsOf } from './scripts/tabs.ts';
import type { Scripts, ScriptsOptions } from './scripts/types.ts';
export type { ChartError } from './types.ts';

export type {
  EarlierText,
  InTheBrowser,
  NotStored,
  Program,
  ReadStorage,
  RemoveResult,
  SaveResult,
  ScriptEditing,
  ScriptError,
  ScriptId,
  ScriptLimits,
  ScriptList,
  ScriptProblem,
  Scripts,
  ScriptsOptions,
  ScriptsState,
  ScriptStorage,
  StoreAnswer,
  StoredScript,
  Trial,
  UnsavedText,
  Unsent,
  WaitingScripts,
  Writing,
} from './scripts/types.ts';

/**
 * The scripts of a trader, for `available` of the indicators. Experimental: until 1.0 every release can change it. Nothing is loaded
 * before a chart watches it, and the sandbox starts with the first script that is shown. Charts that get the same object share both.
 */
export const scripts = (options: ScriptsOptions): Scripts =>
  createScripts(options, {
    time: Date.now,
    clock: systemClock,
    page: browserPage,
    openFrame,
    channel: () => new MessageChannel(),
    openTab: () => tabsOf(globalThis.navigator?.locks),
  });
