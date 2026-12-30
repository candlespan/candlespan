// Usage: node test/mutation-changed.ts origin/main: breaks the lines of src/ that a branch changes in small ways, and fails when the unit
// tests run them and too often notice nothing. A line that no unit test runs is only a notice, for a browser test may check it.
import { execFileSync } from 'node:child_process'
import { relative } from 'node:path'

type Mutant = { fileName: string; status: string; mutatorName: string; location: { start: { line: number } } }

/** In percent, of the mutants that a unit test runs. All of src/ has about 90, and few parts of it have less than this. */
const LEAST = 75

/** `src/a.ts:3-5` for each run of lines that a diff without context adds or changes. */
export function changedLines(diff: string): string[] {
  let file = ''
  return diff.split('\n').flatMap((line) => {
    if (line.startsWith('+++ b/')) file = line.slice('+++ b/'.length)
    const [, start, count = '1'] = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line) ?? []
    return start && count !== '0' ? [`${file}:${start}-${Number(start) + Number(count) - 1}`] : []
  })
}

async function check(base: string): Promise<boolean> {
  const diff = ['diff', '--unified=0', '--no-color', '--no-ext-diff', '--diff-filter=d', `${base}...HEAD`, '--', 'src/*.ts']
  const changed = changedLines(execFileSync('git', diff, { encoding: 'utf8', maxBuffer: 2 ** 28 }))
  if (!changed.length) {
    console.log('No line of src/ has changed.')
    return true
  }
  // `as string`: the compiler would check the types of Stryker, which have mistakes.
  const { Stryker } = (await import('@stryker-mutator/core' as string)) as { Stryker: new (options: object) => { runMutationTest(): Promise<Mutant[]> } }
  const { default: config } = (await import('../stryker.config.mjs' as string)) as { default: { mutate: string[] } }
  // Not the command: it splits the `{a,b}` of a pattern at the comma.
  const mutate = [...changed, ...config.mutate.filter((pattern) => pattern.startsWith('!'))]
  // A static mutant, such as a constant of a file, runs the tests from the start: a tenth of them take most of the time.
  const mutants = await new Stryker({ mutate, ignoreStatic: true }).runMutationTest()
  const withState = (...states: string[]) => mutants.filter(({ status }) => states.includes(status))
  const [noticed, survived, unseen] = [withState('Killed', 'Timeout'), withState('Survived'), withState('NoCoverage')]
  // One alone is often a change that nobody could notice, and in a small fix it would be half of them.
  const isEnough = survived.length <= 1 || noticed.length >= (LEAST / 100) * (noticed.length + survived.length)

  if (process.env.GITHUB_ACTIONS) {
    const tell = (kind: string, title: string, those: Mutant[]) => {
      for (const { fileName, location, mutatorName } of those) console.log(`::${kind} file=${relative('', fileName)},line=${location.start.line},title=${title}::${mutatorName}`)
    }
    tell(isEnough ? 'warning' : 'error', 'No unit test notices when this breaks', survived)
    tell('notice', 'No unit test runs this', unseen)
  }
  console.log(`Of the changed lines ${noticed.length} mutants were noticed, ${survived.length} were not, and no unit test runs ${unseen.length}.`)
  if (!isEnough) console.error(`Less than ${LEAST}% were noticed. The list above shows each one that was not: CONTRIBUTING.md says what to do.`)
  return isEnough
}

if (import.meta.main && !(await check(process.argv[2] ?? 'origin/main'))) process.exitCode = 1
