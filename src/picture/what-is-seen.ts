/** What the texts over the canvases look like, drawn again on a canvas where the browser has put them. Buttons and fields are left out. */

/** Needs somebody to press it, or lies over the chart only as long as somebody uses it. */
const CONTROLS =
  'button, input, select, textarea, [role=dialog], [role=menu], [role=listbox], [role=toolbar], [data-part=focus-ring], [data-part=opened-by-page]';

/** In CSS pixels of the window. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Seen {
  /** Around the texts and icons, without the boxes that they stand in. */
  readonly box: Box;
  readonly draw: () => void;
}

interface Line {
  readonly chars: string[];
  readonly rects: DOMRect[];
}

const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

const isClear = (color: string) => color === 'transparent' || /[,/]\s*0\)$/.test(color);

/** The color and the size of the short line in front of a text, which is a gradient of one color. */
export function dashOf(image: string, size: string): { color: string; width: number; height: number } | null {
  const color = /^linear-gradient\((\w+\([^)]*\)|#\w+)/.exec(image)?.[1];
  const [width, height] = size.split(' ').map(parseFloat);
  return color && width && height ? { color, width, height } : null;
}

/** The soft edges of a text: each color with its width. */
export function shadowsOf(textShadow: string): { color: string; blur: number }[] {
  return [...textShadow.matchAll(/(\w+\([^)]*\)|#\w+)\s+\S+px\s+\S+px\s+([\d.]+)px/g)].map(([, color, blur]) => ({
    color: color!,
    blur: Number(blur),
  }));
}

/**
 * `element` without the buttons at its ends, whose place would be empty: `rest` is what stays of what is in it, and `gone` are the boxes
 * of the buttons. The distance to the edge stays as it was.
 */
export function withoutControls(element: Box, rest: Box, gone: readonly Box[]): Box {
  const { left, top, right, bottom } = element;
  const all = around([rest, ...gone]);
  return {
    left: all.left < rest.left ? rest.left - (all.left - left) : left,
    right: all.right > rest.right ? rest.right + (right - all.right) : right,
    top,
    bottom: gone.some((box) => box.top >= rest.bottom) ? rest.bottom + (right - all.right) : bottom,
  };
}

/** By its place, because a digit can be as wide as all others and a canvas knows nothing of that. */
function linesOf(node: Text): Line[] {
  const range = document.createRange();
  const lines: Line[] = [];
  let at = 0;
  for (const char of node.data) {
    range.setStart(node, at);
    range.setEnd(node, (at += char.length));
    const [rect] = range.getClientRects();
    // A space at the end of a line, or one of several.
    if (!rect?.width) {
      continue;
    }
    const line = lines.at(-1);
    if (line && Math.abs(line.rects[0]!.top - rect.top) < rect.height / 2) {
      line.chars.push(char);
      line.rects.push(rect);
    } else {
      lines.push({ chars: [char], rects: [rect] });
    }
  }
  return lines;
}

/** `context` draws in CSS pixels of the window, `density` device pixels for each. */
export function drawSeen(context: CanvasRenderingContext2D, root: HTMLElement, density: number): void {
  const window = root.ownerDocument.defaultView!;

  const written = (node: Text, style: CSSStyleDeclaration): Seen[] =>
    linesOf(node).map(({ chars, rects }) => {
      const box = around(rects);
      const draw = () => {
        const { fontStyle, fontWeight, fontSize, fontFamily, color } = style;
        Object.assign(context, {
          font: `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`,
          fillStyle: color,
          textBaseline: 'alphabetic',
          textAlign: 'left',
        });
        const whole = chars.join('');
        const { width, fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(whole);
        const y = box.top + (box.bottom - box.top - ascent - descent) / 2 + ascent;
        const isPlain = Math.abs(width - (box.right - box.left)) < 0.5;
        const write = () => {
          if (isPlain) {
            return context.fillText(whole, box.left, y);
          }
          chars.forEach((char, i) =>
            context.fillText(char, rects[i]!.left + (rects[i]!.width - context.measureText(char).width) / 2, y),
          );
        };
        for (const { color: shadowColor, blur } of shadowsOf(style.textShadow)) {
          context.save();
          Object.assign(context, { shadowColor, shadowBlur: blur * density });
          write();
          context.restore();
        }
        write();
        if (!style.textDecorationLine.includes('underline')) {
          return;
        }
        context.save();
        Object.assign(context, { strokeStyle: style.textDecorationColor, lineWidth: 1 });
        if (style.textDecorationStyle === 'dotted') {
          context.setLineDash([1, 2]);
        }
        context.beginPath();
        context.moveTo(box.left, y + 3.5);
        context.lineTo(box.right, y + 3.5);
        context.stroke();
        context.restore();
      };
      return { box, draw };
    });

  const sign = (svg: SVGSVGElement): Seen | null => {
    const box = svg.getBoundingClientRect();
    const { width } = svg.viewBox.baseVal;
    if (!box.width || !width) {
      return null;
    }
    const draw = () => {
      context.save();
      context.transform(box.width / width, 0, 0, box.width / width, box.left, box.top);
      for (const path of svg.querySelectorAll('path')) {
        const { fill, stroke, strokeWidth } = window.getComputedStyle(path);
        const shape = new Path2D(path.getAttribute('d') ?? '');
        Object.assign(context, {
          fillStyle: fill,
          strokeStyle: stroke,
          lineWidth: parseFloat(strokeWidth),
          lineCap: 'round',
          lineJoin: 'round',
        });
        if (fill !== 'none') {
          context.fill(shape);
        }
        if (stroke !== 'none') {
          context.stroke(shape);
        }
      }
      context.restore();
    };
    return { box, draw };
  };

  /** The surface, the border and the short line in front of the text. */
  const surface = (style: CSSStyleDeclaration, { left, top, right, bottom }: Box) => {
    const [width, height] = [right - left, bottom - top];
    const border = parseFloat(style.borderTopWidth) || 0;
    const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, width / 2, height / 2);
    if (!isClear(style.backgroundColor)) {
      context.fillStyle = style.backgroundColor;
      context.beginPath();
      context.roundRect(left, top, width, height, radius);
      context.fill();
    }
    if (border && style.borderTopStyle !== 'none' && !isClear(style.borderTopColor)) {
      Object.assign(context, { strokeStyle: style.borderTopColor, lineWidth: border });
      context.beginPath();
      context.roundRect(
        left + border / 2,
        top + border / 2,
        width - border,
        height - border,
        Math.max(0, radius - border / 2),
      );
      context.stroke();
    }
    const dash = dashOf(style.backgroundImage, style.backgroundSize);
    if (!dash) {
      return;
    }
    context.fillStyle = dash.color;
    context.fillRect(left, top + (height - dash.height) / 2, dash.width, dash.height);
  };

  // shortcut: an <img> or a <canvas> in a label of the page is left out, draw it here once somebody has one in the plot.
  const seen = (element: Element, gone: Box[]): Seen | null => {
    if (element.matches(CONTROLS)) {
      const box = element.getBoundingClientRect();
      if (box.width) {
        gone.push(box);
      }
      return null;
    }
    if (element instanceof window.SVGSVGElement) {
      return window.getComputedStyle(element).visibility === 'hidden' ? null : sign(element);
    }
    const style = window.getComputedStyle(element);
    // For a screen reader, and what is hidden: a child can be visible again.
    if (style.display === 'none' || style.opacity === '0' || style.clipPath !== 'none') {
      return null;
    }
    const here: Box[] = [];
    const inside = [...element.childNodes].flatMap((child) => {
      if (child.nodeType === 3) {
        return style.visibility === 'hidden' ? [] : written(child as Text, style);
      }
      return child.nodeType === 1 ? (seen(child as Element, here) ?? []) : [];
    });
    gone.push(...here);
    // A surface without anything on it is that of buttons alone.
    if (!inside.length) {
      return null;
    }
    const box = around(inside.map((each) => each.box));
    const own = element.getBoundingClientRect();
    const draw = () => {
      context.save();
      context.globalAlpha *= Number(style.opacity);
      if (style.visibility !== 'hidden' && style.display !== 'contents') {
        surface(style, here.length ? withoutControls(own, box, here) : own);
      }
      if (style.overflowX !== 'visible') {
        context.beginPath();
        context.rect(own.left, own.top, own.width, own.height);
        context.clip();
      }
      for (const each of inside) {
        each.draw();
      }
      context.restore();
    };
    return { box, draw };
  };

  // The canvases have no texts for it, and the background of the chart is painted already.
  for (const child of root.children) {
    seen(child, [])?.draw();
  }
}
