import { Component, DestroyRef, inject, Injectable, input, signal } from '@angular/core';
import { chartState, type CustomChart } from '@candlespan/angular';

@Injectable({ providedIn: 'root' })
export class NoteStore {
  text = '';
}

/** Stands in a panel of the chart, see `modules` in app.ts. */
@Component({
  selector: 'app-notes',
  template: `<label
    >Notes, now at {{ state().symbol
    }}<textarea #field rows="3" [value]="text()" (input)="text.set(field.value)"></textarea>
  </label>`,
  styles: 'label { display: grid; gap: 4px } textarea { font: inherit; resize: vertical }',
})
export class Notes {
  readonly chart = input.required<CustomChart>();
  protected readonly state = chartState(this.chart);
  private readonly store = inject(NoteStore);
  protected readonly text = signal(this.store.text);

  constructor() {
    // The panel closes, or the chart goes.
    inject(DestroyRef).onDestroy(() => (this.store.text = this.text()));
  }
}
