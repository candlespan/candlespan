import { customPanel } from '../../../src/custom-panel.ts';

export const news = customPanel({
  name: 'news',
  title: 'News',
  content: (element) => void (element.textContent = 'None'),
});
