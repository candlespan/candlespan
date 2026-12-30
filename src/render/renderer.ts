import type { DrawList } from './draw-list.ts';

export interface Renderer {
  draw(target: CanvasRenderingContext2D, width: number, height: number, background: number, list: DrawList): void;
  onRestore(callback: () => void): () => void;
}
