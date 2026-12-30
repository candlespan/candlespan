// The page that test/browser/angular-server.spec.ts has rendered in Node. It takes the elements over.
import { appWith, config } from '../helpers/angular-app.ts'; // first, for the compiler in it
import { bootstrapApplication } from '@angular/platform-browser';
import { feed } from './wrapper-page.ts';

const datafeed = feed();
window.feedOfServerPage = datafeed;
await bootstrapApplication(appWith({ symbol: 'AAPL', interval: '1D', datafeed }), config());
