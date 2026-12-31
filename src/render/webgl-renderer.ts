import { drawOnCanvas } from './draw-on-canvas.ts';
import type { Renderer } from './renderer.ts';

// The alpha of a pixel that a shader returns is how much stays of what is under it, so 0 is opaque.

const rectVertex = `#version 300 es
layout(location = 0) in vec4 rect;
layout(location = 1) in vec4 color;
uniform vec2 resolution;
flat out vec4 fill;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 clip = (rect.xy + corner * rect.zw) / resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  fill = color;
}`;

const rectFragment = `#version 300 es
precision mediump float;
flat in vec4 fill;
out vec4 pixel;
void main() {
  pixel = vec4(fill.rgb, 1.0 - fill.a);
}`;

// Comments stand outside of the shaders, where the build takes them out.

// A segment is a box around the line. `at` is the place in it: along the line from its start, and across. `reach` is one
// pixel more than the line, for the soft edge.
const lineVertex = `#version 300 es
layout(location = 0) in vec4 ends;
layout(location = 1) in vec4 color;
layout(location = 2) in float width;
uniform vec2 resolution;
flat out vec4 fill;
flat out float span;
flat out float half_width;
out vec2 at;
void main() {
  vec2 delta = ends.zw - ends.xy;
  span = length(delta);
  half_width = width / 2.0;
  float reach = half_width + 1.0;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  at = mix(vec2(-reach), vec2(span + reach, reach), corner);
  vec2 along = span > 0.0 ? delta / span : vec2(1.0, 0.0);
  vec2 clip = (ends.xy + along * at.x + vec2(-along.y, along.x) * at.y) / resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  fill = color;
}`;

// `covered` is how much of a pixel at this distance lies inside the line.
const lineFragment = `#version 300 es
precision highp float;
flat in vec4 fill;
flat in float span;
flat in float half_width;
in vec2 at;
uniform bool masked;
out vec4 pixel;
void main() {
  float away = distance(at, vec2(clamp(at.x, 0.0, span), 0.0));
  float covered = min(away + 0.5, half_width) - max(away - 0.5, -half_width);
  pixel = vec4(fill.rgb, masked ? 1.0 : 1.0 - fill.a * max(covered, 0.0));
}`;

// `begin` has x, both heights there and the x of the end, `rest` both heights there and slope and start of the fade.
// Every corner is a number that came in, not a mix of two, so neighbours have the same corners to the last bit.
const stripVertex = `#version 300 es
layout(location = 0) in vec4 begin;
layout(location = 1) in vec4 color;
layout(location = 2) in vec4 rest;
uniform vec2 resolution;
flat out vec4 fill;
out float stays;
void main() {
  bool ends = gl_VertexID > 1;
  vec2 heights = ends ? rest.xy : begin.yz;
  vec2 corner = vec2(ends ? begin.w : begin.x, (gl_VertexID & 1) == 0 ? heights.x : heights.y);
  vec2 clip = corner / resolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  fill = color;
  stays = corner.y * rest.z + rest.w;
}`;

const stripFragment = `#version 300 es
precision highp float;
flat in vec4 fill;
in float stays;
out vec4 pixel;
void main() {
  pixel = vec4(fill.rgb, 1.0 - fill.a * clamp(stays, 0.0, 1.0));
}`;

/** What the context needs to draw one kind of shape from the bound buffer. */
function createShape(gl: WebGL2RenderingContext, vertex: string, fragment: string, words: number) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);

  const attributes = gl.createVertexArray();
  gl.bindVertexArray(attributes);
  const layout = [
    [4, gl.FLOAT, 0],
    [4, gl.UNSIGNED_BYTE, 16],
    [words - 5, gl.FLOAT, 20],
  ] as const;
  for (const [location, [size, type, offset]] of layout.entries()) {
    if (!size) {
      continue; // a rectangle has nothing after its color
    }
    gl.vertexAttribPointer(location, size, type, true, words * 4, offset);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribDivisor(location, 1);
  }
  return {
    program,
    attributes,
    linked: gl.getProgramParameter(program, gl.LINK_STATUS) as boolean,
    resolution: gl.getUniformLocation(program, 'resolution'),
    masked: gl.getUniformLocation(program, 'masked'),
  };
}

/** Where the browser has no WebGL2, a driver rejects a shader or the context is lost, a frame is drawn on the canvas itself. */
export function createWebGlRenderer(): Renderer {
  // Firefox reads an OffscreenCanvas back into memory for each copy, but from version 140 on it copies an element on the
  // graphics card. Chromium blocks WebGL on elements when its graphics process ends twice in a short time.
  const element = CSS.supports('-moz-appearance', 'none') || typeof OffscreenCanvas !== 'function';
  const canvas = element ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
  // Its alpha is the mask of a line, and 1 everywhere else.
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false }) as WebGL2RenderingContext | null;
  if (!gl) {
    return { draw: drawOnCanvas, onRestore: () => () => {} };
  }

  function init(gl: WebGL2RenderingContext) {
    // One buffer for everything: every batch is uploaded right before it is drawn.
    // shortcut: 10,000 batches, as when a module alternates rect and line for 5,000 bars, take about 50 ms, and a line
    // that changes its color at each of them 30. One program for both shapes would need a single batch for the first.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.enable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    return {
      rect: createShape(gl, rectVertex, rectFragment, 5),
      line: createShape(gl, lineVertex, lineFragment, 6),
      // Made for the first area, because most charts have none.
      strip: undefined as ReturnType<typeof createShape> | undefined,
    };
  }

  let shapes = init(gl);

  const hasFullBuffer = () => gl.drawingBufferWidth === canvas.width && gl.drawingBufferHeight === canvas.height;

  /** Sets everything about blending, so a draw that fails halfway leaves nothing behind for the next chart. */
  function blend(alphaEquation: GLenum, from: GLenum, to: GLenum, alphaFrom: GLenum, alphaTo: GLenum): void {
    gl!.blendEquationSeparate(gl!.FUNC_ADD, alphaEquation);
    gl!.blendFuncSeparate(from, to, alphaFrom, alphaTo);
  }

  const restoreCallbacks = new Set<() => void>();
  // Without preventDefault the browser never restores the context.
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    // After the end of its graphics process Chromium copies nothing from a canvas that still has its old size.
    canvas.width++;
    shapes = init(gl);
    for (const callback of restoreCallbacks) {
      callback();
    }
  });

  return {
    draw(target, width, height, background, list) {
      const withoutWebGl = () => drawOnCanvas(target, width, height, background, list);
      if (gl.isContextLost()) {
        return withoutWebGl();
      }
      const { line, strip } = list.buffers;
      if (strip.count) {
        shapes.strip ??= createShape(gl, stripVertex, stripFragment, strip.stride);
      }
      // Without lines a chart does not need their shader, and the same goes for areas.
      if (!shapes.rect.linked || (line.count && !shapes.line.linked) || (strip.count && !shapes.strip!.linked)) {
        return withoutWebGl();
      }
      // Resizing reallocates the drawing buffer, so the shared canvas only grows.
      if (canvas.width < width) {
        canvas.width = width;
      }
      if (canvas.height < height) {
        canvas.height = height;
      }
      // The browser gives a canvas that is too large a smaller buffer without an error, and everything would be drawn
      // in the wrong place. The widest by the tallest chart can be too large although each of them is not.
      if (!hasFullBuffer()) {
        canvas.width = width;
        canvas.height = height;
        if (!hasFullBuffer()) {
          // A lost context has no buffer at all.
          if (gl.isContextLost()) {
            return withoutWebGl();
          }
          // The size is not in the text, because that is translated.
          throw new Error('the chart is too large for this browser', { cause: `${width} x ${height} pixels` });
        }
      }
      const bottom = canvas.height - height;
      gl.viewport(0, bottom, width, height);
      gl.scissor(0, bottom, width, height);
      gl.clearColor((background & 255) / 255, ((background >>> 8) & 255) / 255, ((background >>> 16) & 255) / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const { shape, clip, first, count } of list.batches) {
        const left = Math.max(0, clip.left);
        const right = Math.min(width, clip.right);
        const top = Math.max(0, clip.top);
        const low = Math.min(height, clip.bottom);
        // A negative size would be an error that keeps the scissor of the batch before.
        if (right <= left || low <= top) {
          continue;
        }
        gl.scissor(left, canvas.height - low, right - left, low - top);
        const { program, attributes, resolution, masked } = shapes[shape]!;
        gl.useProgram(program);
        gl.bindVertexArray(attributes);
        gl.uniform2f(resolution, width, height);
        gl.uniform1i(masked, 0); // only lines have it, for the others this does nothing
        const { words, stride } = list.buffers[shape];
        gl.bufferData(gl.ARRAY_BUFFER, words, gl.STREAM_DRAW, first * stride, count * stride);
        const paint = () => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        if (shape !== 'line' || count === 1) {
          blend(gl.FUNC_ADD, gl.ONE_MINUS_SRC_ALPHA, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
          paint();
          continue;
        }
        // Segments overlap at their joints, but a line has to cover each pixel once. So they first go into the mask,
        // where the one that covers most of a pixel wins.
        blend(gl.MIN, gl.ZERO, gl.ONE, gl.ONE, gl.ONE);
        paint();
        // Then again with their color through the mask. The first one at a pixel also sets its alpha back to 1, which
        // closes the mask for the others.
        gl.uniform1i(masked, 1);
        blend(gl.FUNC_ADD, gl.ONE_MINUS_DST_ALPHA, gl.DST_ALPHA, gl.ONE, gl.ZERO);
        paint();
      }
      target.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
      // Lost on the way, it has copied nothing.
      if (gl.isContextLost()) {
        withoutWebGl();
      }
    },
    onRestore(callback) {
      restoreCallbacks.add(callback);
      return () => void restoreCallbacks.delete(callback);
    },
  };
}
