/**
 * The whole text of a Worker, and the line of it on which line 1 of the program stands. A program that ends our function by
 * itself has to open another one for the rest of the text, and in that one `break` finds no `label`. So the label is random,
 * and new for each start. The program begins right after our brace, so its lines stay its own.
 */
export function workerText(
  part: string,
  code: string,
  label: string,
): { readonly text: string; readonly first: number } {
  // What an engine takes for the end of a line.
  const first = part.split(/\r\n|[\n\r\u2028\u2029]/).length + 1;
  return {
    text: `${part}\ncandlespan(${first}, function (exports, require) {${label}: {${code}\nbreak ${label}; }})`,
    first,
  };
}
