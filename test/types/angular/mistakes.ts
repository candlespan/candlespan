// Angular has no comment for a line that has to be an error, as TypeScript has. test/package.ts looks for one in each line with
// "wrong:", and in no other.
import { Component } from '@angular/core';
import { CandlespanChart } from '../../../src/angular.ts';
import type { Datafeed } from '../../../src/index.ts';
import { volume } from '../../../src/volume.ts';

@Component({
  selector: 'app-mistakes',
  imports: [CandlespanChart],
  template: `
    <button (click)="box.chart()?.modules?.orders?.open()">wrong: not enabled</button>
    <button (click)="box.chart()?.modules?.volume?.set({ color: 'no' })">wrong: no such color</button>
    <p>{{ box.state()?.price }} wrong: no price is in it</p>
    <candlespan-chart #box [options]="options" />
    <candlespan-chart [options]="withoutDatafeed" title="wrong: no datafeed" />
    <candlespan-chart [options]="noInterval" title="wrong: case matters" />
    <candlespan-chart title="wrong: no options" />
    <candlespan-chart [options]="options" [symbol]="'DEMO'" title="wrong: no such input" />
  `,
})
export class Mistakes {
  readonly options = { symbol: 'DEMO', interval: '1m' as const, datafeed: {} as Datafeed, modules: [volume()] };
  readonly withoutDatafeed = { symbol: 'DEMO', interval: '1m' as const };
  readonly noInterval = { symbol: 'DEMO', interval: '1H' as const, datafeed: {} as Datafeed };
}
