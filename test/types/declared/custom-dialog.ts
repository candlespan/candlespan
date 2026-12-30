import { customDialog } from '../../../src/custom-dialog.ts';

export const news = customDialog({
  name: 'news',
  title: 'News',
  content: (element) => void (element.textContent = 'None'),
});
