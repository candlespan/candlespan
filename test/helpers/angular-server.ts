import '@angular/compiler'; // before the others
import { bootstrapApplication } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';
import type { ChartOptions } from '../../src/index.ts';
import { appWith, config } from './angular-app.ts';

// The build of a server writes this into the code of Angular. Without it Angular waits for a window after the rendering.
Object.assign(globalThis, { ngServerMode: true });

/** What a server makes of `document`, which has an `<app-root>`. */
export function rendered(options: ChartOptions, document: string): Promise<string> {
  const providers = [...config().providers, provideServerRendering()];
  return renderApplication((context) => bootstrapApplication(appWith(options), { providers }, context), {
    document,
    url: '/',
  });
}
