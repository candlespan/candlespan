// npm run values -- scripts/trend.ts > values.csv: the value of each plot at each bar, for a spreadsheet.
import { readFileSync } from 'node:fs';
import { barsOf } from './market.ts';
import { tryScript } from './try-script.ts';

const [file = 'scripts/trend.ts', prices = 'bars.csv'] = process.argv.slice(2);
const csv = readFileSync(prices, 'utf8');
try {
  const { values } = tryScript(file, csv).answer;
  const names = Object.keys(values);
  console.log(['time', ...names].join());
  barsOf(csv).forEach(({ time }, i) => {
    console.log([new Date(time).toISOString(), ...names.map((name) => values[name]![i] ?? '')].join());
  });
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
