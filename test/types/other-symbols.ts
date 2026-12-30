// Checked by `npm run check` and never run: every @ts-expect-error has to be an error, and nothing else may be one.
import type { ChartModule } from '../../src/index.ts';
import { links } from '../../src/links.ts';
import { otherSymbols, pricesAt } from '../../src/other-symbols.ts';
import { places } from '../../src/places.ts';

export const index: ChartModule = {
  name: 'index',
  attach({ addMenu, datafeed, link, loadSymbol, main, setScale, show }) {
    const spx = loadSymbol(otherSymbols, 'SPX');
    loadSymbol(otherSymbols, 'SPX', datafeed()).reload(datafeed());
    spx.missing satisfies 'loading' | 'failed' | null;
    // @ts-expect-error what loads it comes with the module
    loadSymbol('SPX');
    // @ts-expect-error nobody can write these rules
    loadSymbol({}, 'SPX');
    // @ts-expect-error this shows a place
    loadSymbol(places, 'SPX');
    // @ts-expect-error this loads symbols
    void show(otherSymbols, 'latest');
    // @ts-expect-error this connects charts
    void show(links, 'latest');
    // @ts-expect-error this shows a place
    link(places);
    // @ts-expect-error these are no menus
    addMenu(links);
    // @ts-expect-error this shows a place, and writes nothing on an axis
    setScale({ labels: places });
    // @ts-expect-error its bars only tell
    spx.bars.push(spx.bars[0]!);
    // @ts-expect-error without a timezone it would be the one of the computer
    pricesAt([], spx.bars, { interval: '1D' });
    const price = (index: number) => spx.bars[index]?.close ?? null;
    main.addLayer({ draw() {}, other: { symbol: spx, price } });
    // @ts-expect-error nobody can say what is drawn without its prices
    main.addLayer({ draw() {}, other: { symbol: spx } });
    // @ts-expect-error a symbol is no text here
    main.addLayer({ draw() {}, other: { symbol: 'SPX', price } });
  },
};
