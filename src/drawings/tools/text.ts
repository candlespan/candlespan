import { COLOR, defineDrawing, SIZE, TEXT } from './define.ts';

/** Words at a place. */
export const text = /* @__PURE__ */ defineDrawing({
  id: 'text',
  name: 'Text',
  group: 'Notes',
  icon: 'M5 7V5h14v2M12 5v14M9 19h6',
  points: 1,
  opensForm: true,
  inputs: { text: TEXT, color: COLOR, size: SIZE },
  // Without words there is still something that can be seen, selected and deleted.
  shapes: ({ points: [at], inputs: { text, color, size } }) => [{ text: text || '…', at, color, size: Number(size) }],
});
