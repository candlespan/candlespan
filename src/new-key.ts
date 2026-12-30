/** 16 characters of A-Z a-z 0-9 - _. Not `crypto.randomUUID`, which is missing on a page without https. */
export const newKey = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
