// Usage: node test/mutation-changed.ts origin/main: breaks the lines of src/ that a branch changes in small ways, and fails when the unit
// tests run them and too often notice nothing. A line that no unit test runs is only a notice, for a browser test may check it. A line whose
// format alone has changed does not count.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

type Mutant = { fileName: string; status: string; mutatorName: string; location: { start: { line: number } } };

/** In percent, of the mutants that a unit test runs. All of src/ has about 90, and few parts of it have less than this. */
const LEAST = 75;

/** `src/a.ts:3-5` for each run of lines that a diff without context adds or changes. */
export function changedLines(diff: string): string[] {
  let file = '';
  return diff.split('\n').flatMap((line) => {
    if (line.startsWith('+++ b/')) {
      file = line.slice('+++ b/'.length);
    }
    const [, start, count = '1'] = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line) ?? [];
    return start && count !== '0' ? [`${file}:${start}-${Number(start) + Number(count) - 1}`] : [];
  });
}

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/**
 * The lines of src/ that the last commit of a branch has and `base` had not, where the branch began. The old code gets the braces and the
 * format of today first, so a line whose format alone is new does not count, and one that says something else does. Nor does one count that
 * only stands further in or out. shortcut: git cannot leave out the indentation alone, so more or fewer spaces inside of a text do not count either.
 */
export function changedSince(base: string, repository = at('')): string[] {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repository, maxBuffer: 2 ** 28 });
  const folder = mkdtempSync(join(tmpdir(), 'candlespan-changed-'));
  try {
    for (const [name, commit] of [
      ['old', git('merge-base', base, 'HEAD').toString().trim()],
      ['new', 'HEAD'],
    ] as const) {
      mkdirSync(join(folder, name));
      execFileSync('tar', ['-x', '-C', join(folder, name)], { input: git('archive', commit, 'src') });
    }
    const braces = [at('node_modules/oxlint/bin/oxlint'), '-A', 'all', '-D', 'curly', '--fix', 'old/src'];
    // Each pass writes those of an `if` that stands in one of the pass before.
    for (let pass = 0; pass < 4; pass++) {
      spawnSync(process.execPath, braces, { cwd: folder });
    }
    execFileSync(process.execPath, [at('node_modules/oxfmt/bin/oxfmt'), '-c', at('.oxfmtrc.jsonc'), 'old/src'], {
      cwd: folder,
    });
    const options = [
      '--no-index',
      '--ignore-space-change',
      '--unified=0',
      '--no-color',
      '--no-ext-diff',
      '--diff-filter=d',
    ];
    // From the new folder, so that the diff has the paths of the repository. The status is 1 when there is a difference.
    const { status, stdout, stderr } = spawnSync('git', ['diff', ...options, '../old/src', 'src'], {
      cwd: join(folder, 'new'),
      encoding: 'utf8',
      maxBuffer: 2 ** 28,
    });
    if (status !== 0 && status !== 1) {
      throw new Error(`git diff failed: ${stderr}`);
    }
    return changedLines(stdout).filter((lines) => lines.includes('.ts:'));
  } finally {
    rmSync(folder, { recursive: true });
  }
}

async function check(base: string): Promise<boolean> {
  const changed = changedSince(base);
  if (!changed.length) {
    console.log('No line of src/ has changed.');
    return true;
  }
  // `as string`: the compiler would check the types of Stryker, which have mistakes.
  const { Stryker } = (await import('@stryker-mutator/core' as string)) as {
    Stryker: new (options: object) => { runMutationTest(): Promise<Mutant[]> };
  };
  const { default: config } = (await import('../stryker.config.mjs' as string)) as { default: { mutate: string[] } };
  // Not the command: it splits the `{a,b}` of a pattern at the comma.
  const mutate = [...changed, ...config.mutate.filter((pattern) => pattern.startsWith('!'))];
  // A static mutant, such as a constant of a file, runs the tests from the start: a tenth of them take most of the time.
  const mutants = await new Stryker({ mutate, ignoreStatic: true }).runMutationTest();
  const withState = (...states: string[]) => mutants.filter(({ status }) => states.includes(status));
  const [noticed, survived, unseen] = [withState('Killed', 'Timeout'), withState('Survived'), withState('NoCoverage')];
  // One alone is often a change that nobody could notice, and in a small fix it would be half of them.
  const isEnough = survived.length <= 1 || noticed.length >= (LEAST / 100) * (noticed.length + survived.length);

  if (process.env.GITHUB_ACTIONS) {
    const tell = (kind: string, title: string, those: Mutant[]) => {
      for (const { fileName, location, mutatorName } of those) {
        console.log(
          `::${kind} file=${relative('', fileName)},line=${location.start.line},title=${title}::${mutatorName}`,
        );
      }
    };
    tell(isEnough ? 'warning' : 'error', 'No unit test notices when this breaks', survived);
    tell('notice', 'No unit test runs this', unseen);
  }
  console.log(
    `Of the changed lines ${noticed.length} mutants were noticed, ${survived.length} were not, and no unit test runs ${unseen.length}.`,
  );
  if (!isEnough) {
    console.error(
      `Less than ${LEAST}% were noticed. The list above shows each one that was not: CONTRIBUTING.md says what to do.`,
    );
  }
  return isEnough;
}

if (import.meta.main && !(await check(process.argv[2] ?? 'origin/main'))) {
  process.exitCode = 1;
}
