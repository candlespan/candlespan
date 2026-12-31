import type { ModuleChart } from '../module-types.ts';
import type { ChartState } from '../types.ts';
import type { ChartDrawings } from './chart/chart-drawings.ts';
import { openForm, type DrawingForm } from './form.ts';
import { openList, type DrawingList } from './list.ts';

/** The form of the selected drawing, or the list. One of them at a time, because they stand at the same place. */
export interface Panels {
  readonly isListOpen: boolean;
  /** Null closes it. */
  edit(key: string | null): void;
  /** `back`: gives the focus to where it was. Default: the chart gets it. */
  toggleList(isOpen?: boolean, back?: () => void): void;
  /** As everything is now. */
  show(): void;
}

/** `changed`: one has opened or closed. */
export function createPanels(
  chart: Pick<ModuleChart, 'main' | 'text' | 'show'>,
  drawings: ChartDrawings,
  state: () => Pick<ChartState, 'timezone' | 'language' | 'info' | 'symbol' | 'theme'>,
  isMissing: (key: string) => boolean,
  changed: () => void,
): Panels {
  let form: DrawingForm | null = null;
  let list: DrawingList | null = null;
  let written: unknown; // the language that they were made with

  const edit = (key: string | null) => {
    if (form?.key === key) {
      return;
    }
    form?.close();
    if (key === null || !drawings.canChange) {
      return;
    }
    list?.close();
    drawings.select(key, true);
    form = openForm(chart, drawings, state, key, () => {
      form = null;
      changed();
    });
    changed();
  };
  const toggleList = (isOpen = !list, back?: () => void) => {
    if (isOpen === Boolean(list)) {
      return;
    }
    if (!isOpen) {
      return list?.close();
    }
    if (!drawings.canChange) {
      return;
    }
    form?.close();
    list = openList(chart, drawings, state, isMissing, (hadFocus) => {
      list = null;
      changed();
      if (hadFocus) {
        back?.();
      }
    });
    changed();
  };

  return {
    get isListOpen() {
      return list !== null;
    },
    edit,
    toggleList,
    show() {
      const { language } = state();
      const isOther = written !== undefined && written !== language;
      written = language;
      if (!drawings.canChange || isOther) {
        list?.close();
      }
      // The state still has one that goes in this moment.
      const isGone = form && (drawings.state.selected !== form.key || !drawings.find(form.key));
      if (!drawings.canChange || isOther || isGone) {
        form?.close();
      }
      form?.show();
      list?.show();
    },
  };
}
