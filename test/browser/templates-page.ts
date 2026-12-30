// The template as its README says, on a page that forbids everything inline.
import { ledger } from '../../templates/ledger/ledger.ts';
import { manySymbols } from '../helpers/many-symbols.ts';

declare global {
  interface Window {
    ledger: ReturnType<typeof ledger>;
    violations: string[];
  }
}

window.violations = [];
document.addEventListener('securitypolicyviolation', ({ violatedDirective, sourceFile }) => {
  window.violations.push(`${violatedDirective} ${sourceFile}`);
});
const html = await (await fetch('/templates/ledger/ledger.html')).text();
document.body.append(...new DOMParser().parseFromString(html, 'text/html').body.children);

window.ledger = ledger(document.querySelector<HTMLElement>('.ledger')!, {
  datafeed: manySymbols(),
  symbol: 'AAPL',
  search: async () => [{ symbol: 'MSFT', name: 'Microsoft' }],
  since: async () => ({ price: 100, day: '2026-01-02' }),
});
