/** Whether a key is one of an input method. Safari ends the composition before it tells of the Enter or Escape that did it: then only 229 says so. */
export const isOfInputMethod = (event: KeyboardEvent): boolean => event.isComposing || event.keyCode === 229;
