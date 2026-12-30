import { compiled } from './compiled.ts';

// The entry of a Worker that turns one source into JavaScript. A Worker, because some texts of a few lines take minutes.
onmessage = ({ data }: MessageEvent<string>) => postMessage(compiled(data));
