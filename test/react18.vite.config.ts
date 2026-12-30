import { mergeConfig } from 'vite';
import config from '../vite.config.ts';

// The same pages with React 18 under the names of the current one.
export default mergeConfig(config, {
  cacheDir: 'node_modules/.vite-react18',
  resolve: { alias: { react: 'react-18', 'react-dom': 'react-dom-18' } },
});
