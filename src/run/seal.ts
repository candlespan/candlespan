import { NAMES } from './globals.ts';

// Takes everything out of a global object that a script must not have, and freezes the rest, or a run could keep prices for the next one,
// which would foretell a bar. New syntax of a browser can bring another object that `ses` does not know, as the error of `using` is one.
// So the tests with programs that try to get out, or to remember, belong to every update of the browsers.

// The build sets the file of `ses` in front of ours. `harden` is there after `lockdown`.
declare const lockdown: (options: Readonly<Record<string, string>>) => void;
declare const harden: (value: object) => void;

// The name `Reflect` goes too.
const { construct, deleteProperty, ownKeys } = Reflect;
const { freeze, getOwnPropertyDescriptor, getPrototypeOf } = Object;

export interface Realm {
  readonly global: object;
  /** `global` and what it inherits, up to but without Object.prototype. */
  readonly chain: readonly object[];
  /** The functions whose names were taken away. */
  readonly gone: object[];
}

export function realmOf(global: object): Realm {
  const chain: object[] = [];
  for (let object = global; object && object !== Object.prototype; object = getPrototypeOf(object)) {
    chain.push(object);
  }
  return { global, chain, gone: [] };
}

const stays = (name: string | symbol) => NAMES.has(name as string);

/** `names` takes `harden` away, and `gone` needs it after that. */
let hardenLater: typeof harden;

export type StepName = 'chance' | 'lockdown' | 'error' | 'names' | 'gone' | 'freeze';

/** In this order. A test leaves one out, to see that it is needed. */
export const STEPS: readonly (readonly [name: StepName, step: (realm: Realm) => void])[] = [
  // After `lockdown` it cannot be deleted any more.
  ['chance', () => void deleteProperty(Math, 'random')],
  [
    'lockdown',
    () => {
      lockdown({
        evalTaming: 'no-eval',
        errorTaming: 'unsafe', // or no error has a line
        overrideTaming: 'min', // the strictest one: `error.name = 'x'` works on a plain Error, but throws on a TypeError
        consoleTaming: 'unsafe',
        errorTrapping: 'none',
        unhandledRejectionTrapping: 'none',
        reporting: 'none',
      });
      hardenLater = harden;
    },
  ],
  // The one of `ses` lets two setters of the engine through, `prepareStackTrace` and `stackTraceLimit`. `gone` closes them too, but only
  // where the engine has the error of `using`, which inherits from its own `Error`.
  [
    'error',
    ({ global }) => {
      const Shared = Error.prototype.constructor;
      const Ours = function (...values: unknown[]): object {
        return construct(Shared, values, new.target ?? Shared);
      };
      Object.defineProperties(Ours, {
        name: { value: 'Error' },
        prototype: { value: Error.prototype, writable: false },
      });
      Object.assign(global, { Error: freeze(Ours) });
    },
  ],
  [
    'names',
    ({ chain, gone }) => {
      for (const object of chain) {
        for (const name of ownKeys(object).filter((each) => !stays(each))) {
          const { value } = getOwnPropertyDescriptor(object, name)!;
          if (deleteProperty(object, name) && typeof value === 'function') {
            gone.push(value);
          }
        }
      }
    },
  ],
  // Syntax still gives some of them, such as the error of `using`. Before `names` it would freeze the names in place, and `fetch` stays.
  [
    'gone',
    ({ gone }) => {
      for (const one of gone) {
        try {
          hardenLater(one);
        } catch {} // It does not hold up the others.
      }
    },
  ],
  ['freeze', ({ chain }) => [...chain, Math].forEach((object) => freeze(object))],
];

/** All steps, then `checkSealed`. What it throws means: start nothing. */
export function seal(global: object): void {
  const realm = realmOf(global);
  for (const [, step] of STEPS) {
    step(realm);
  }
  checkSealed(realm);
}

/** Throws for a name that is left and may not be, for anything in the chain that is not frozen, and if text still becomes code. */
export function checkSealed({ chain }: Realm): void {
  for (const object of chain) {
    const left = ownKeys(object).find((name) => !stays(name) && !isHarmless(getOwnPropertyDescriptor(object, name)!));
    if (left !== undefined) {
      throw new Error(`sandbox: "${String(left)}" cannot be taken away`);
    }
    if (!Object.isFrozen(object)) {
      throw new Error('sandbox: the global object is not frozen');
    }
  }
  for (const { constructor } of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    let made: unknown;
    try {
      made = constructor('');
    } catch {} // As it should be.
    if (made) {
      throw new Error('sandbox: a text still becomes code');
    }
  }
}

/** Chrome has two numbers that cannot be deleted, `TEMPORARY` and `PERSISTENT`. One more in a new browser must not stop every script. */
const isHarmless = ({ value, get, set }: PropertyDescriptor) =>
  !get && !set && ['number', 'string', 'boolean', 'undefined'].includes(typeof value);
