import { expect, test } from 'vitest';
import { forbiddenImports, sandboxPart } from '../helpers/import-rules.ts';
import { files, importsOf, modules, type SourceFile } from '../helpers/sources.ts';

/** Runs a script in Node, for the tools of somebody who writes one. It puts the walk and the checks of the page together. */
const FOR_NODE = 'src/script/run.ts';
const checksOfPage = /^src\/(definition|scripts\/program-from)\.ts$/;

/** Reads the text of a script, in a Worker of its own. */
const COMPILER = 'src/sandbox/compiled.ts';

/** It has no page and no chart in it, and gives a script the clock of the exchange. */
const SHARED = ['src/scale/time-zone.ts', 'src/nearly.ts'];

/** What runs in the sandbox knows the page only by its messages, and nothing of the page knows it. */
function forbiddenInScripts(sources: SourceFile[]): string[] {
  const messages = 'src/scripts/messages.ts';
  return sources.flatMap((file) => {
    const own = sandboxPart(file.path);
    const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) => {
      const part = sandboxPart(target);
      if (target === FOR_NODE) {
        return false;
      }
      if (target === 'sucrase') {
        return file.path === COMPILER;
      }
      if (file.path === FOR_NODE) {
        return typeOnly || part === 'run' || checksOfPage.test(target);
      }
      if (!own) {
        return !part;
      }
      if (target === messages) {
        return own === 'sandbox' || (own === 'run' && typeOnly);
      }
      return (
        part === own ||
        (own === 'run' && (part === 'script' || SHARED.includes(target))) ||
        (own === 'sandbox' && part === 'run')
      );
    };
    return importsOf(file)
      .filter((each) => !allowed(each))
      .map(({ target }) => `${file.path} -> ${target}`);
  });
}

test('scripts know only the types of the indicators, and nothing of the core knows scripts', () => {
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  const good = [
    file(
      'src/scripts/study.ts',
      "import type { LaterIndicator } from '../indicators/later.ts'",
      "import type { Bar } from '../types.ts'",
      "import { because } from '../tell-page.ts'",
      "import { translate } from '../text.ts'",
      "import { button } from '../controls/button.ts'",
      "import { MESSAGES } from './messages.ts'",
    ),
    file(
      'src/scripts.ts',
      "export type { ShownText } from './indicators.ts'",
      "export { scripts } from './scripts/create-scripts.ts'",
    ),
  ];
  const bad = [
    file(
      'src/scripts/study.ts',
      "import { english } from '../indicators/define.ts'",
      "import { ChartError } from '../types.ts'",
      "import type { Loader } from '../data/loader.ts'",
      "import type { Volume } from '../volume.ts'",
    ),
    file('src/indicators/catalog.ts', "import type { ScriptId } from '../scripts/types.ts'"),
  ];
  const core = file('src/chart/legend.ts', "import type { ScriptId } from '../scripts/types.ts'");
  // Also before `./scripts` is an entry point.
  for (const names of [modules, [...modules, 'scripts']]) {
    expect(forbiddenImports(good, names)).toEqual([]);
    expect(forbiddenImports(bad, names)).toEqual([
      'src/scripts/study.ts -> src/indicators/define.ts',
      'src/scripts/study.ts -> src/types.ts',
      'src/scripts/study.ts -> src/data/loader.ts',
      'src/scripts/study.ts -> src/volume.ts',
      'src/indicators/catalog.ts -> src/scripts/types.ts',
    ]);
  }
  expect(forbiddenImports([core], [...modules, 'scripts'])).toEqual(['src/chart/legend.ts -> src/scripts/types.ts']);
});

test('the sandbox and the page know nothing of each other but their messages', () => {
  expect(forbiddenInScripts(files.filter(({ path }) => path.startsWith('src/')))).toEqual([]);
});

test('the rule for the sandbox notices what is forbidden', () => {
  const file = (path: string, ...lines: string[]) => ({ path, text: lines.join('\n') });
  const good = [
    file('src/script/averages.ts', "import { a } from './sums.ts'"),
    file(
      'src/run/walk.ts',
      "import { sma } from '../script/averages.ts'",
      "import { a } from './guard.ts'",
      "import type { Problem } from '../scripts/messages.ts'",
      "import { toZoned } from '../scale/time-zone.ts'",
    ),
    file(
      'src/sandbox/worker.ts',
      "import { seal } from '../run/seal.ts'",
      "import { a } from './series.ts'",
      "import { MESSAGES } from '../scripts/messages.ts'",
    ),
    file('src/scripts/runs.ts', "import { MESSAGES } from './messages.ts'"),
    file('src/chart/chart-view.ts', "import type { Bar } from '../types.ts'"),
    file(
      'src/script/run.ts',
      "import { walk } from '../run/walk.ts'",
      "import { programFrom } from '../scripts/program-from.ts'",
      "import type { Bar } from '../types.ts'",
    ),
  ];
  expect(forbiddenInScripts(good)).toEqual([]);
  const bad = [
    file(
      'src/script/averages.ts',
      "import type { Guard } from '../run/guard.ts'",
      "import type { Problem } from '../scripts/messages.ts'",
      "import { a } from '../indicators/averages.ts'",
    ),
    file(
      'src/run/walk.ts',
      "import { FORMATS } from '../scripts/messages.ts'",
      "import type { Bar } from '../types.ts'",
      "import { a } from '../sandbox/series.ts'",
      "import 'ses'",
    ),
    file(
      'src/sandbox/worker.ts',
      "import { sma } from '../script/averages.ts'",
      "import { a } from '../scripts/runs.ts'",
      "import { b } from '../index.ts'",
    ),
    file(
      'src/scripts/runs.ts',
      "import { walk } from '../run/walk.ts'",
      "import type { Series } from '../sandbox/series.ts'",
    ),
    file('src/indicators/builtin.ts', "import { sma } from '../script/averages.ts'"),
    file('src/index.ts', "const lazy = () => import('./run/seal.ts')"),
    file('src/script/run.ts', "import { runs } from '../scripts/runs.ts'"),
    file('src/scripts/saving.ts', "import { runWithoutSandbox } from '../script/run.ts'"),
  ];
  expect(forbiddenInScripts(bad)).toEqual([
    'src/script/averages.ts -> src/run/guard.ts',
    'src/script/averages.ts -> src/scripts/messages.ts',
    'src/script/averages.ts -> src/indicators/averages.ts',
    'src/run/walk.ts -> src/scripts/messages.ts',
    'src/run/walk.ts -> src/types.ts',
    'src/run/walk.ts -> src/sandbox/series.ts',
    'src/run/walk.ts -> ses',
    'src/sandbox/worker.ts -> src/script/averages.ts',
    'src/sandbox/worker.ts -> src/scripts/runs.ts',
    'src/sandbox/worker.ts -> src/index.ts',
    'src/scripts/runs.ts -> src/run/walk.ts',
    'src/scripts/runs.ts -> src/sandbox/series.ts',
    'src/indicators/builtin.ts -> src/script/averages.ts',
    'src/index.ts -> src/run/seal.ts',
    'src/script/run.ts -> src/scripts/runs.ts',
    'src/scripts/saving.ts -> src/script/run.ts',
  ]);
  // The rule for the core and its modules leaves the three to this one.
  expect(
    forbiddenImports([
      file('src/run/walk.ts', "import type { Bar } from '../types.ts'", "import { a } from '../volume.ts'"),
    ]),
  ).toEqual([]);
});

/** The frame of the large editor belongs to no page: it shares only the types of its messages, and no page has it in its own code. */
const forbiddenAroundMonaco = (sources: SourceFile[]) =>
  sources
    .filter(({ path }) => /^(src|monaco)\//.test(path))
    .flatMap((file) => {
      const isFrame = file.path.startsWith('monaco/');
      const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) =>
        isFrame
          ? !target.startsWith('src/') || (typeOnly && target === 'src/scripts/editor/messages.ts')
          : !/^monaco(\/|-editor)/.test(target);
      return importsOf(file)
        .filter((each) => !allowed(each))
        .map(({ target }) => `${file.path} -> ${target}`);
    });

test('the frame of Monaco knows nothing of the library, and the library has no Monaco', () => {
  expect(files.some(({ path }) => path === 'monaco/editor.ts')).toBe(true);
  expect(forbiddenAroundMonaco(files)).toEqual([]);
  const bad = [
    {
      path: 'monaco/a.ts',
      text: "import { EXAMPLE } from '../src/scripts/editor/example.ts'\nimport { x } from '../src/scripts/editor/messages.ts'",
    },
    { path: 'src/a.ts', text: "import { editor } from 'monaco-editor'\nimport { hexOf } from '../monaco/hex-of.ts'" },
  ];
  expect(forbiddenAroundMonaco(bad)).toEqual([
    'monaco/a.ts -> src/scripts/editor/example.ts',
    'monaco/a.ts -> src/scripts/editor/messages.ts',
    'src/a.ts -> monaco-editor',
    'src/a.ts -> monaco/hex-of.ts',
  ]);
});
