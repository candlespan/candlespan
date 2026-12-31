export interface PageOfScripts {
  visible(): boolean;
  /** Calls `run` when the page is closed, reloaded or put away. Returns the end of it. */
  onLeave(run: () => void): () => void;
}

/** Without a document, as on a server: visible, and never left. */
export const browserPage: PageOfScripts = {
  visible: () => typeof document === 'undefined' || !document.hidden,
  onLeave(run) {
    if (typeof window === 'undefined') {
      return () => {};
    }
    window.addEventListener('pagehide', run);
    return () => window.removeEventListener('pagehide', run);
  },
};
