import type { ScriptAnswer } from './types.ts';

/** Characters of a source. */
export const MOST_SOURCE = 200_000;

/** What scripts tell a trader, as plain texts that the chart translates. */
export const texts = Object.freeze({
  from: 'From {author}',
  unreadable: 'it cannot be read',
  otherText: 'its settings are not those of its text, save it again',
  unreadableProgram: 'cannot be read, look for a name that is declared twice or a bracket',
  hasError: 'has an error',
  newerPage: 'needs a newer version of this page',
  inLine: 'line {line}: {problem}',
  script: 'script',
  scriptBy: 'script by {author}',
  tooSlow: 'stopped, too slow',
  blocked: 'stopped by your broker',
  crashed: '{script} was running when the page closed. Start it again?',
  tooMuchHistory: 'needs more history than this page allows',
  unavailable: 'scripts are not available',
  mine: 'My scripts',
  missing: 'no longer in your scripts',
  elsewhere: 'not in this browser, perhaps on another device',
  newScript: 'New script',
  tooLarge: 'larger than {size}',
  noAnswer: 'The server did not answer',
  noScripts: 'There are no scripts in this file',
  tooMany: 'more than {count} scripts',
  noEditor: 'The editor could not be loaded',
});

export const TOO_SLOW: ScriptAnswer = Object.freeze({
  type: 'problem',
  problem: Object.freeze({ text: texts.tooSlow }),
  again: 'press',
  line: null,
});

/** Of the broker, before anything runs. */
export const BLOCKED: ScriptAnswer = Object.freeze({
  type: 'problem',
  problem: Object.freeze({ text: texts.blocked }),
  again: 'bars',
  line: null,
});
export const TOO_MUCH_HISTORY: ScriptAnswer = Object.freeze({
  type: 'problem',
  problem: Object.freeze({ text: texts.tooMuchHistory }),
  again: 'change',
  line: null,
});

/** The sandbox does not start. */
export const UNAVAILABLE: ScriptAnswer = Object.freeze({
  type: 'problem',
  problem: Object.freeze({ text: texts.unavailable }),
  again: 'press',
  line: null,
});
