export interface Drawable {
  /** The window that shows it now. */
  readonly view: Pick<Window, 'document' | 'requestAnimationFrame'>;
  draw(): void;
}

/** Many requests per frame lead to one draw. */
export interface FrameScheduler {
  request(item: Drawable): void;
  cancel(item: Drawable): void;
}

export function createFrameScheduler(): FrameScheduler {
  // One frame for each window: a hidden one gets none, and what another one shows must not wait for it. By its document,
  // since a window that loads another page stays the same and loses the frame.
  const frames = new Map<Document, Set<Drawable>>();

  function run(document: Document, items: Set<Drawable>): void {
    if (frames.get(document) === items) {
      frames.delete(document);
    }
    for (const item of items) {
      // One broken chart must not stop the others.
      try {
        item.draw();
      } catch (error) {
        console.error(error);
      }
    }
  }

  function cancel(item: Drawable): void {
    // Not only in its window: it may stand in another one since the request. The frame still comes and draws nothing: by
    // now its number can be that of another one, of the next page in that window.
    for (const [document, items] of frames) {
      if (items.delete(item) && !items.size) {
        frames.delete(document);
      }
    }
  }

  return {
    request(item) {
      const { view } = item;
      const { document } = view;
      const waiting = frames.get(document);
      if (waiting?.has(item)) {
        return;
      }
      cancel(item);
      if (waiting) {
        return void waiting.add(item);
      }
      const items = new Set([item]);
      frames.set(document, items);
      view.requestAnimationFrame(() => run(document, items));
    },
    cancel,
  };
}
