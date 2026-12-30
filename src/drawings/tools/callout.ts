import { COLOR, defineDrawing, SIZE, TEXT } from './define.ts';

/** Words about a place, beside it: the first point is the place, the second one is where they stand. */
export const callout = /* @__PURE__ */ defineDrawing({
  id: 'callout',
  name: 'Callout',
  group: 'Notes',
  icon: 'M4 5h16v10h-9l-5 4v-4H4z',
  points: 2,
  opensForm: true,
  inputs: { text: TEXT, color: COLOR, size: SIZE },
  shapes({ points: [place, words], inputs: { text, color, size } }) {
    const isLeft = words[0] < place[0];
    return [
      { line: [place, words], color },
      {
        // Without words there is still something that can be seen.
        text: text || '…',
        // Beside its handle.
        at: [words[0] + (isLeft ? -8 : 8), words[1]],
        align: isLeft ? 'right' : 'left',
        color,
        size: Number(size),
      },
    ];
  },
});
