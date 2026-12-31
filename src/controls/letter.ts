/**
 * The letter that a shortcut goes by. A Russian or Greek keyboard writes none of ours, and there the place of the key counts.
 * With a Latin one what it writes counts, because Z has another place on a German or French keyboard.
 */
export const letterOf = ({ key, code }: Pick<KeyboardEvent, 'key' | 'code'>): string =>
  (/^(?!\p{Script=Latin})[\p{L}\p{M}]/u.test(key) ? code.slice('Key'.length) : key).toLowerCase();
