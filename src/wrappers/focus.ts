const FOCUSABLE = 'input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])';

/** A dialog has looked for something to focus before a framework has rendered into `host`. Call it after that. */
export function focusFirstField(host: HTMLElement): void {
  const { activeElement } = host.getRootNode() as Document | ShadowRoot;
  if (!host.closest('[data-part=dialog]') || host.contains(activeElement)) {
    return;
  }
  const fields = [...host.querySelectorAll<HTMLElement>(FOCUSABLE)];
  fields.find((field) => !field.matches(':disabled') && field.getClientRects().length)?.focus();
}
