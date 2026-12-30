// What the type of our texts allows. Checked by tsc, never run.
import { language } from '../../src/i18n.ts';
import { checkTexts, type LibraryText } from '../../src/i18n/pl.ts';

type Texts = Partial<Record<LibraryText | 'Acme Trend', string>>;

const texts = { 'Not live': 'Nicht live', 'Acme Trend': 'Acme-Trend' };
language({ locale: 'de', texts });
void checkTexts(texts, ['Acme Trend']);
void ({ 'Not live': 'Nicht live', Layouts: 'Layouts', 'Acme Trend': 'Acme-Trend' } satisfies Texts);
// @ts-expect-error it is `Not live`
void ({ 'Not Live': 'Nicht live' } satisfies Texts);
