export { chartAttachment, type AttachedChart } from './svelte/chart-attachment.ts';
export { chartContent, chartState } from './svelte/chart-content.ts';
export type { Content, CustomChart } from './controls/content.ts';
// The type of chartAttachment names them, so a package that wraps it and emits declarations needs them here too.
export type { AnyModule, ModuleEntry } from './index.ts';
