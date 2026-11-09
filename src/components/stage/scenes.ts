// One painter per project. Each scene is drawn from that project's own
// material and may be a short film: a list of plates the stage flips through.

import type { Art, ChartRow, Work } from "@/lib/works";
import {
  ASCENT,
  DISPLAY_TYPE,
  drawLine,
  findSky,
  fitSize,
  INK_TYPE,
  lineBreaks,
  LIT_TONES,
  PRINTED_TONES,
  surface,
  widthInEms,
  type Painting,
  type Rect,
  type Viewport,
} from "./painters";

export type Scene = {
  plates: Painting[];
  // Plates still to come. The stage paints these one per frame.
  unpainted?: (() => Painting)[];
  interval: number;
  hit: Rect;
};

type Title = { lines: string[]; size: number; top: number; blockH: number };
type Context = CanvasRenderingContext2D;

const TITLE_LEADING = 0.96;
const SOLID_WHITE = ["rgb(255,255,255)", "rgb(214,214,214)"] as const;

export function imagesFor(art: Art) {
  return art.kind === "footage" || art.kind === "flipbook" || art.kind === "specimens"
    ? art.frames
    : [];
}

function layoutTitle(
  context: Context,
  view: Viewport,
  title: string,
  share = 1,
): Title {
  const words = title.split(" ");
  const usable = (view.width - view.gutter * 2) * share;
  const tallest = view.height * (view.portrait ? 0.3 : 0.38);
  const { lines, size } = (view.portrait ? [words] : lineBreaks(words))
    .map((candidate) => ({
      lines: candidate,
      size: fitSize(context, view, candidate, INK_TYPE, usable, tallest, TITLE_LEADING),
    }))
    .reduce((best, next) => (next.size > best.size ? next : best));
  const blockH = lines.length * size * TITLE_LEADING;
  const band = Math.max(view.gutter, 24);
  return { lines, size, blockH, top: view.height - view.hiddenBottom - band - blockH };
}

function drawTitle(
  context: Context,
  view: Viewport,
  { lines, size, top }: Title,
  tones: readonly [string, string],
) {
  lines.forEach((line, index) => {
    drawLine(context, view, line, view.gutter, top + index * size * TITLE_LEADING + size * ASCENT, size, INK_TYPE, tones);
  });
}

// Holds the type on solid ink where moving pictures would otherwise run under it.
function scrim(context: Context, view: Viewport, { top }: Title) {
  const fade = context.createLinearGradient(0, top - view.height * 0.16, 0, top + 18);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  context.fillStyle = fade;
  context.fillRect(0, top - view.height * 0.16, view.width, view.height);
}

function regrade(
  canvas: HTMLCanvasElement,
  context: Context,
  tone: (luma: number) => number,
) {
  const printed = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = printed;
  for (let i = 0; i < data.length; i += 4) {
    const luma = (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) / 255;
    data[i] = data[i + 1] = data[i + 2] = 255 * Math.min(1, Math.max(0, tone(luma)));
  }
  context.putImageData(printed, 0, 0);
}

const hitAll = (view: Viewport): Rect => ({
  x: 0,
  y: 0,
  w: view.width,
  h: view.height - view.hiddenBottom,
});

type Placed = { x: number; y: number; drawnW: number; drawnH: number };

const smooth = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// Where Jak stands in the source GIF, as fractions of its frame.
const JAK = { x: 0.575, y: 0.84, reachX: 0.1, reachY: 0.24 };

// The arc is saturated blue with a white core. Everything else falls away,
// except Jak himself, who stays lit in a pool around where he stands.
function electrify(canvas: HTMLCanvasElement, context: Context, view: Viewport, placed: Placed) {
  const printed = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = printed;
  const dotW = view.width / canvas.width;
  const dotH = view.height / canvas.height;
  let i = 0;
  for (let row = 0; row < canvas.height; row += 1) {
    const v = ((row * dotH - placed.y) / placed.drawnH - JAK.y) / JAK.reachY;
    for (let column = 0; column < canvas.width; column += 1, i += 4) {
      const luma = (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) / 255;
      const blue = Math.max(0, (data[i + 2] - data[i]) / 255 - 0.3) * 4.5;
      const arc = Math.min(1, blue + smooth(0.74, 0.94, luma));
      let lit = 0;
      // The grass around him is darker than he is, so it drops out with the
      // rest. Most of the frame is this dark, so it skips the distance too.
      if (luma > 0.36) {
        const u = ((column * dotW - placed.x) / placed.drawnW - JAK.x) / JAK.reachX;
        const reach = Math.sqrt(u * u + v * v);
        lit = smooth(0.36, 0.66, luma) * (1 - smooth(0.62, 1, reach));
      }
      data[i] = data[i + 1] = data[i + 2] = 255 * Math.max(arc, lit);
    }
  }
  context.putImageData(printed, 0, 0);
}

// The first plate now, so the scene is never blank. A whole film painted at
// once blocks the page for seconds on a phone.
function film(
  images: HTMLImageElement[],
  interval: number,
  view: Viewport,
  paint: (image: HTMLImageElement) => Painting,
): Scene {
  const [first, ...others] = images;
  return {
    plates: [paint(first)],
    unpainted: others.map((image) => () => paint(image)),
    interval,
    hit: hitAll(view),
  };
}

// Only what burns survives: the lightning and the characters at its heart.
function footage(
  view: Viewport,
  work: Work,
  images: HTMLImageElement[],
  focusX: number,
): Scene {
  const { width: w, height: h } = view;
  return film(images, 166, view, (image) => {
    const { canvas, context } = surface(view, "#000");
    const title = layoutTitle(context, view, work.title);
    const zoom = view.portrait ? 1.3 : 1.7;
    const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom;
    const drawnW = image.naturalWidth * scale;
    const drawnH = image.naturalHeight * scale;
    const x = Math.min(0, Math.max(w - drawnW, w / 2 - drawnW * focusX));
    // The GIF ends at Jak's feet, so its bottom edge sits just above the title.
    const y = Math.min(0, title.top - 10 - drawnH);
    context.drawImage(image, x, y, drawnW, drawnH);
    electrify(canvas, context, view, { x, y, drawnW, drawnH });
    context.fillStyle = "#000";
    context.fillRect(0, title.top - 10, w, h);
    drawTitle(context, view, title, SOLID_WHITE);
    return { canvas, paper: false };
  });
}

// The right-hand or full-height stage for a tall subject beside the type.
function tallSubject(view: Viewport, height: number) {
  return {
    size: height,
    centreX: view.portrait ? view.width / 2 : view.width * 0.77,
  };
}

function specimens(view: Viewport, work: Work, images: HTMLImageElement[]): Scene {
  const h = view.height;
  return film(images, 640, view, (image) => {
    const { canvas, context } = surface(view, "#000");
    const title = layoutTitle(context, view, work.title, view.portrait ? 1 : 0.56);
    const room = view.portrait ? title.top + 30 : h;
    const { size, centreX } = tallSubject(view, room * (view.portrait ? 1.18 : 1.75));
    context.imageSmoothingQuality = "high";
    context.drawImage(image, centreX - size / 2, (room - size) / 2, size, size);
    regrade(canvas, context, (luma) => Math.pow(luma, 0.85) * 1.08);
    drawTitle(context, view, title, SOLID_WHITE);
    return { canvas, paper: false };
  });
}

function flipbook(view: Viewport, work: Work, images: HTMLImageElement[]): Scene {
  const { width: w, height: h } = view;
  return film(images, 760, view, (image) => {
    const { canvas, context } = surface(view, "#000");
    const title = layoutTitle(context, view, work.title, view.portrait ? 1 : 0.56);
    const scale = view.portrait
      ? Math.max(w / image.naturalWidth, h / image.naturalHeight)
      : (h * 1.04) / image.naturalHeight;
    const drawnW = image.naturalWidth * scale;
    const drawnH = image.naturalHeight * scale;
    const centreX = view.portrait ? w / 2 : w * 0.77;
    context.drawImage(image, centreX - drawnW / 2, (h - drawnH) / 2, drawnW, drawnH);

    const printed = context.getImageData(0, 0, canvas.width, canvas.height);
    const sky = findSky(printed.data);
    const { data } = printed;
    for (let i = 0; i < data.length; i += 4) {
      const isSky =
        sky &&
        Math.abs(data[i] - sky[0]) < 14 &&
        Math.abs(data[i + 1] - sky[1]) < 14 &&
        Math.abs(data[i + 2] - sky[2]) < 14;
      const luma = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
      const toned = isSky ? 0 : Math.max(0, (luma - 127.5) * 1.3 + 127.5);
      data[i] = data[i + 1] = data[i + 2] = toned;
    }
    context.putImageData(printed, 0, 0);

    if (!view.portrait) {
      // Feathers the frame's vertical edges into the stage.
      const left = centreX - drawnW / 2;
      const feather = drawnW * 0.14;
      for (const [from, to] of [[left, left + feather], [left + drawnW, left + drawnW - feather]]) {
        const fade = context.createLinearGradient(from, 0, to, 0);
        fade.addColorStop(0, "rgba(0,0,0,1)");
        fade.addColorStop(1, "rgba(0,0,0,0)");
        context.fillStyle = fade;
        context.fillRect(Math.min(from, to), 0, feather, h);
      }
    } else {
      scrim(context, view, title);
    }
    drawTitle(context, view, title, SOLID_WHITE);
    return { canvas, paper: false };
  });
}

// One finding from the document at a time, as large as the page allows.
// Small body text cannot survive the dot screen.
function passage(view: Viewport, work: Work, excerpts: string[]): Scene {
  const probe = surface(view, "#fff");
  const title = layoutTitle(probe.context, view, work.title);
  const band = Math.max(view.gutter, 24);
  const type = { weight: 600, track: -0.03 };
  const roomW = view.width - view.gutter * 2;
  const roomH = title.top - band - 30;
  const leading = 1.04;
  const spaceEm = 0.25;

  const plates = excerpts.map((excerpt) => {
    const words = excerpt.split(" ").map((word) => ({
      word,
      em: widthInEms(probe.context, view, word, type),
    }));
    const widest = Math.max(...words.map(({ em }) => em));

    const wrap = (size: number) => {
      const placed: { word: string; x: number; line: number }[] = [];
      let x = 0;
      let line = 0;
      words.forEach(({ word, em }) => {
        if (x > 0 && x + em * size > roomW) {
          x = 0;
          line += 1;
        }
        placed.push({ word, x, line });
        x += (em + spaceEm) * size;
      });
      return { placed, lines: line + 1 };
    };

    let low = 12;
    let high = Math.min(roomW / widest, view.height * 0.2);
    for (let step = 0; step < 18; step += 1) {
      const size = (low + high) / 2;
      if (wrap(size).lines * size * leading <= roomH) low = size;
      else high = size;
    }
    const size = low;

    const { canvas, context } = surface(view, "#fff");
    wrap(size).placed.forEach(({ word, x, line }) => {
      drawLine(
        context,
        view,
        word,
        view.gutter + x,
        band + line * size * leading + size * ASCENT,
        size,
        type,
        ["rgb(0,0,0)", "rgb(0,0,0)"],
      );
    });
    drawTitle(context, view, title, PRINTED_TONES);
    return { canvas, paper: true };
  });
  return { plates, interval: 2400, hit: hitAll(view) };
}

function calendar(
  view: Viewport,
  work: Work,
  year: number,
  month: number,
  events: number[][],
): Scene {
  const probe = surface(view, "#000");
  const title = layoutTitle(probe.context, view, work.title);
  const band = Math.max(view.gutter, 24);
  const firstDay = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const rows = Math.ceil((firstDay + days) / 7);
  const gap = view.portrait ? 4 : 8;
  const cellW = (view.width - view.gutter * 2 - gap * 6) / 7;
  const cellH = (title.top - band - 22 - gap * (rows - 1)) / rows;
  const numeral = Math.min(cellW * 0.56, cellH * 0.56);
  const lit = new Set(events.flat());

  const plates = events.map((active) => {
    const { canvas, context } = surface(view, "#000");
    for (let day = 1; day <= days; day += 1) {
      const place = firstDay + day - 1;
      const x = view.gutter + (place % 7) * (cellW + gap);
      const y = band + Math.floor(place / 7) * (cellH + gap);
      const bright = active.includes(day);
      if (lit.has(day)) {
        context.fillStyle = bright ? "#fff" : "rgb(112,112,112)";
        context.fillRect(x, y, cellW, cellH);
      }
      const tone = lit.has(day) ? "rgb(0,0,0)" : "rgb(120,120,120)";
      drawLine(context, view, String(day), x + cellW * 0.1, y + numeral * 1.02, numeral, DISPLAY_TYPE, [tone, tone]);
    }
    drawTitle(context, view, title, SOLID_WHITE);
    return { canvas, paper: false };
  });
  return { plates, interval: 1000, hit: hitAll(view) };
}

type TreeNode = { label: string; children: number[] };

// The syntax tree of `let add = fn(a, b) { a + b }; add(19, 23)`, by node.
const TREE: TreeNode[] = [
  { label: "program", children: [1, 9] },
  { label: "let", children: [2, 3] },
  { label: "add", children: [] },
  { label: "fn", children: [4, 5, 6] },
  { label: "a", children: [] },
  { label: "b", children: [] },
  { label: "+", children: [7, 8] },
  { label: "a", children: [] },
  { label: "b", children: [] },
  { label: "call", children: [10, 11, 12] },
  { label: "add", children: [] },
  { label: "19", children: [] },
  { label: "23", children: [] },
];

// The order the evaluator visits them, and the value each one takes.
const EVALUATION: [node: number, value?: string][] = [
  [3], [2], [1], [10], [11], [12], [4, "19"], [5, "23"], [7, "19"], [8, "23"],
  [6, "42"], [9, "42"], [0, "42"],
];

function placeTree(view: Viewport, top: number, bottom: number) {
  let nextLeaf = 0;
  const leaves = TREE.filter((node) => node.children.length === 0).length;
  const left = view.gutter + (view.portrait ? 18 : 60);
  const span = view.width - left * 2;
  const positions = new Map<number, { x: number; depth: number }>();
  const visit = (index: number, depth: number): number => {
    const { children } = TREE[index];
    let x: number;
    if (children.length === 0) {
      x = left + (span * nextLeaf) / (leaves - 1);
      nextLeaf += 1;
    } else {
      const xs = children.map((child) => visit(child, depth + 1));
      x = xs.reduce((sum, value) => sum + value, 0) / xs.length;
    }
    positions.set(index, { x, depth });
    return x;
  };
  visit(0, 0);
  const levels = Math.max(...[...positions.values()].map(({ depth }) => depth));
  const y = (depth: number) => top + ((bottom - top) * depth) / levels;
  return (index: number) => {
    const { x, depth } = positions.get(index)!;
    return { x, y: y(depth) };
  };
}

function tree(view: Viewport, work: Work): Scene {
  const probe = surface(view, "#fff");
  const title = layoutTitle(probe.context, view, work.title);
  const size = view.portrait ? 21 : Math.min(32, view.height * 0.038);
  const radius = size * 0.98;
  const at = placeTree(view, Math.max(view.gutter, 24) + radius * 1.5, title.top - radius - 34);
  const type = { weight: 600, track: -0.02 };

  const plateAfter = (steps: number) => {
    const { canvas, context } = surface(view, "#fff");
    const done = new Map(EVALUATION.slice(0, steps).map(([node, value]) => [node, value]));

    context.strokeStyle = "#000";
    context.lineWidth = 2.4;
    TREE.forEach(({ children }, index) => {
      const from = at(index);
      children.forEach((child) => {
        const to = at(child);
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.stroke();
      });
    });

    TREE.forEach(({ label }, index) => {
      const { x, y } = at(index);
      const visited = done.has(index);
      const shown = done.get(index) ?? label;
      const isAnswer = index === 0 && visited;
      const textSize = isAnswer ? size * 2.5 : size;
      const textW = widthInEms(context, view, shown, type) * textSize;
      const halfW = Math.max(radius * (isAnswer ? 2 : 1), textW / 2 + radius * (view.portrait ? 0.3 : 0.55));
      const halfH = radius * (isAnswer ? 2 : 1);
      context.beginPath();
      context.roundRect(x - halfW, y - halfH, halfW * 2, halfH * 2, halfH);
      context.fillStyle = visited ? "#000" : "#fff";
      context.fill();
      context.stroke();
      const tone = visited ? "rgb(255,255,255)" : "rgb(0,0,0)";
      drawLine(context, view, shown, x - textW / 2, y + textSize * 0.34, textSize, type, [tone, tone]);
    });

    drawTitle(context, view, title, PRINTED_TONES);
    return { canvas, paper: true };
  };

  const stepped = Array.from({ length: EVALUATION.length + 1 }, (_, steps) => plateAfter(steps));
  const hold = stepped[stepped.length - 1];
  return { plates: [...stepped, hold, hold, hold, hold], interval: 460, hit: hitAll(view) };
}

function gates(view: Viewport, work: Work, families: { prefix: string; count: number }[]): Scene {
  const probe = surface(view, "#fff");
  const title = layoutTitle(probe.context, view, work.title);
  const band = Math.max(view.gutter, 24);
  const total = families.reduce((sum, family) => sum + family.count, 0);
  const familyGap = 2;
  const usable = view.width - view.gutter * 2;
  // Whole printed dots, so the bars stay crisp instead of shimmering.
  const dot = view.width / view.cols;
  const unit = Math.max(2, Math.floor(usable / (total + familyGap * (families.length - 1)) / dot)) * dot;
  const barW = Math.max(1, Math.round((unit * 0.62) / dot)) * dot;
  const letter = view.portrait ? 34 : Math.min(84, view.height * 0.1);
  const barsTop = band + letter * 1.25;
  const barsBottom = title.top - 26;
  const slotCentre = barsTop + (barsBottom - barsTop) * 0.46;
  const slot = (barsBottom - barsTop) * 0.05;

  const plates = families.map((_, active) => {
    const { canvas, context } = surface(view, "#fff");
    let x = Math.round(view.gutter / dot) * dot;
    families.forEach(({ prefix, count }, index) => {
      const on = index === active;
      const tone = on ? "rgb(0,0,0)" : "rgb(128,128,128)";
      drawLine(context, view, prefix, x, band + letter * ASCENT, letter, DISPLAY_TYPE, [tone, tone]);
      context.fillStyle = tone;
      for (let bar = 0; bar < count; bar += 1) {
        const barX = x + bar * unit;
        context.fillRect(barX, barsTop, barW, slotCentre - slot - barsTop);
        context.fillRect(barX, slotCentre + slot, barW, barsBottom - slotCentre - slot);
      }
      x += (count + familyGap) * unit;
    });
    drawTitle(context, view, title, PRINTED_TONES);
    return { canvas, paper: true };
  });
  return { plates, interval: 900, hit: hitAll(view) };
}

export function paintScene(
  view: Viewport,
  work: Work,
  images: HTMLImageElement[],
): Scene {
  const { art } = work;
  switch (art.kind) {
    case "footage":
      return footage(view, work, images, art.focusX);
    case "specimens":
      return specimens(view, work, images);
    case "flipbook":
      return flipbook(view, work, images);
    case "passage":
      return passage(view, work, art.excerpts);
    case "calendar":
      return calendar(view, work, art.year, art.month, art.events);
    case "tree":
      return tree(view, work);
    case "gates":
      return gates(view, work, art.families);
  }
}

// Painted before any pictures arrive, so the stage is never empty.
export function paintWaiting(view: Viewport, work: Work): Scene {
  const { canvas, context } = surface(view, "#000");
  const title = layoutTitle(context, view, work.title);
  drawTitle(context, view, title, LIT_TONES);
  return { plates: [{ canvas, paper: false }], interval: 0, hit: hitAll(view) };
}

// A table from the paper, drawn from zero so the bars stay honest.
export function paintChart(view: Viewport, rows: ChartRow[]): Painting {
  const { canvas, context } = surface(view, "#000");
  const band = 74;
  const bottom = view.height - view.hiddenBottom - (view.portrait ? 160 : 112);
  const rowH = (bottom - band) / rows.length;
  const usable = view.width - view.gutter * 2;
  const labelSize = Math.min(view.portrait ? 27 : 36, rowH * 0.3);
  const figureSize = labelSize * 1.4;
  const max = Math.max(...rows.map((row) => row.value));
  const solid = ["rgb(255,255,255)", "rgb(255,255,255)"] as const;

  rows.forEach(({ label, value, shown }, index) => {
    const y = band + index * rowH;
    const barH = rowH * 0.18;
    drawLine(context, view, label, view.gutter, y + figureSize, labelSize, { weight: 600, track: -0.02 }, solid);
    const figureW = widthInEms(context, view, shown, DISPLAY_TYPE) * figureSize;
    drawLine(context, view, shown, view.width - view.gutter - figureW, y + figureSize, figureSize, DISPLAY_TYPE, solid);
    context.fillStyle = value === max ? "#fff" : "rgb(128,128,128)";
    context.fillRect(view.gutter, y + figureSize + rowH * 0.1, (usable * value) / max, barH);
  });

  return { canvas, paper: false };
}
