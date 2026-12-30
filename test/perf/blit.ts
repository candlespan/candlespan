import { DrawList } from '../../src/render/draw-list.ts';
import { createWebGlRenderer } from '../../src/render/webgl-renderer.ts';

const DURATION = 4000;
const CANDLES = 2000;

const params = new URLSearchParams(location.search);
const browser = params.get('browser');
const charts = Number(params.get('charts'));

// Every chart stays on screen, so the browser cannot skip compositing any of them.
const columns = Math.ceil(Math.sqrt(charts));
document.body.style.height = '100vh';
document.body.style.gridTemplate = `repeat(${Math.ceil(charts / columns)}, minmax(0, 1fr)) / repeat(${columns}, minmax(0, 1fr))`;

const targets = Array.from({ length: charts }, (_, i) => {
  const canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.width = 1200 + i * 40;
  canvas.height = 800 + i * 20;
  return canvas.getContext('2d')!;
});

const renderer = createWebGlRenderer();
const list = new DrawList();
const jsTimes: number[] = [];
let start: number | undefined;
let frame = 0;

function draw(time: number): void {
  const before = performance.now();
  for (const target of targets) {
    const { width, height } = target.canvas;
    const step = width / CANDLES;
    list.clear();
    for (let i = 0; i < CANDLES; i++) {
      const open = height / 2 + Math.sin((i + frame) / 50) * height * 0.3;
      const close = height / 2 + Math.sin((i + frame + 7) / 50) * height * 0.3;
      const color = close < open ? 0xff9aa626 : 0xff5053ef;
      const x = Math.floor(i * step);
      const top = Math.round(Math.min(open, close));
      const body = Math.max(1, Math.round(Math.abs(close - open)));
      list.rect(x, top - 10, 1, body + 20, color);
      list.rect(x, top, Math.max(1, Math.floor(step)), body, color);
    }
    renderer.draw(target, width, height, 0xff221713, list);
  }
  start ??= time;
  jsTimes.push(performance.now() - before);
  if (time - start < DURATION) {
    frame++;
    requestAnimationFrame(draw);
    return;
  }
  jsTimes.sort((a, b) => a - b);
  const round = (value: number) => Math.round(value * 10) / 10;
  const result = {
    browser,
    charts,
    fps: round((frame / (time - start)) * 1000),
    jsP95: round(jsTimes[Math.floor(jsTimes.length * 0.95)]!),
  };
  void fetch(`/result${location.search}`, { method: 'POST', body: JSON.stringify(result) });
}

requestAnimationFrame(draw);
