import { localSaved, removeLocalData, together, type LastView, type SavedChart } from '../../../src/storage.ts';

export const mine = localSaved('ann', 'main');
export const place: LastView | null = mine.last;
export const both: SavedChart = together(mine.saved, mine.saved, {});
export const gone: Promise<void> = removeLocalData('ann');
