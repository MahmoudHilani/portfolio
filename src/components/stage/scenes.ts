// One painter per project. Each scene is drawn from that project's own
// material and may be a short film: a list of plates the stage flips through.

import type { Art, Shot, Work } from "@/lib/works";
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
  // Redraws the scene for a moment in time, for scenes that move every frame.
  live?: (now: number) => HTMLCanvasElement;
};

type Title = { lines: string[]; size: number; top: number; blockH: number };
type Context = CanvasRenderingContext2D;

const TITLE_LEADING = 0.96;
const SOLID_WHITE = ["rgb(255,255,255)", "rgb(214,214,214)"] as const;

// Scenes that redraw every frame. They print straight into their own canvas.
export const isLive = (art: Art) => art.kind === "specimens";

export function imagesFor(art: Art) {
  if (art.kind === "flipbook") return art.shots.map((shot) => shot.src);
  return art.kind === "footage" || art.kind === "specimens" ? art.frames : [];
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
  return { lines, size, blockH, top: view.height - band - blockH };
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
  h: view.height,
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
  paint: (image: HTMLImageElement, index: number) => Painting,
): Scene {
  const [first, ...others] = images;
  return {
    plates: [paint(first, 0)],
    unpainted: others.map((image, index) => () => paint(image, index + 1)),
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

// A repeatable scatter, so the slide looks the same on every visit.
const scatter = (seed: number) => {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
};

// The chromosomes float loose above the title, as on a slide before they are
// sorted. Each drifts on its own slow loop and turns as it goes.
function specimens(view: Viewport, work: Work, images: HTMLImageElement[]): Scene {
  const { width: w, height: h } = view;
  const { canvas, context } = surface(view, "#000", true);
  const title = layoutTitle(context, view, work.title, view.portrait ? 1 : 0.56);
  const type = surface(view);
  drawTitle(type.context, view, title, SOLID_WHITE);

  const sprites = images.map((image) => {
    const sprite = document.createElement("canvas");
    sprite.width = image.naturalWidth;
    sprite.height = image.naturalHeight;
    const spriteContext = sprite.getContext("2d", { willReadFrequently: true })!;
    spriteContext.drawImage(image, 0, 0);
    // Some scans carry a stray white row along an edge, which would trace
    // the sprite's square as it turns.
    spriteContext.strokeStyle = "#000";
    spriteContext.lineWidth = 8;
    spriteContext.strokeRect(0, 0, sprite.width, sprite.height);
    regrade(sprite, spriteContext, (luma) => Math.pow(luma, 0.85) * 1.08);
    return sprite;
  });

  const columns = view.portrait ? 3 : 6;
  const rows = Math.ceil(images.length / columns);
  const base = view.portrait ? w * 0.42 : Math.min(w * 0.17, (title.top / rows) * 1.1);
  // Centres keep half a chromosome clear of the title as they drift.
  const roomTop = base * 0.2;
  const cellW = w / columns;
  const cellH = (title.top - base * 0.5 - roomTop) / rows;
  const drifters = images.map((_, index) => {
    const random = (salt: number) => scatter(index * 13 + salt);
    return {
      x: ((index % columns) + 0.5 + (random(1) - 0.5) * 0.5) * cellW,
      y: roomTop + (Math.floor(index / columns) + 0.5 + (random(2) - 0.5) * 0.3) * cellH,
      size: base * (0.75 + random(3) * 0.5),
      reachX: cellW * (0.3 + random(4) * 0.15),
      reachY: cellH * (0.2 + random(5) * 0.1),
      speedX: 0.00012 + random(6) * 0.0001,
      speedY: 0.00009 + random(7) * 0.0001,
      phaseX: random(8) * Math.PI * 2,
      phaseY: random(9) * Math.PI * 2,
      angle: random(10) * Math.PI * 2,
      turn: (random(11) - 0.5) * 0.0003,
    };
  });

  const paint = (now: number) => {
    context.globalCompositeOperation = "source-over";
    context.fillStyle = "#000";
    context.fillRect(0, 0, w, h);
    // Each sprite's black surround must not cover a neighbour it drifts over.
    context.globalCompositeOperation = "lighten";
    drifters.forEach((drifter, index) => {
      context.save();
      context.translate(
        drifter.x + Math.sin(now * drifter.speedX + drifter.phaseX) * drifter.reachX,
        drifter.y + Math.sin(now * drifter.speedY + drifter.phaseY) * drifter.reachY,
      );
      context.rotate(drifter.angle + now * drifter.turn);
      context.drawImage(sprites[index], -drifter.size / 2, -drifter.size / 2, drifter.size, drifter.size);
      context.restore();
    });
    context.globalCompositeOperation = "source-over";
    context.drawImage(type.canvas, 0, 0, w, h);
    return canvas;
  };
  paint(0);

  // They drift a few pixels a second, so thirty prints a second is plenty.
  return { plates: [{ canvas, paper: false }], interval: 32, hit: hitAll(view), live: paint };
}

// The runner stays pinned in one spot while the level changes around him.
// Every shot shares one scale, large enough that each still covers the stage
// once pinned, and one window, so the frame's edges hold still too.
function flipbook(view: Viewport, work: Work, shots: Shot[], images: HTMLImageElement[]): Scene {
  const { width: w, height: h } = view;
  const pinX = view.portrait ? w / 2 : w * 0.77;
  const pinY = h * 0.4;
  const scale = Math.max(
    ...shots.map(({ runner: [x, y], hud = 0 }, index) => {
      const { naturalWidth, naturalHeight } = images[index];
      return Math.max(
        pinY / (y - hud),
        (h - pinY) / (naturalHeight - y),
        view.portrait ? Math.max(pinX / x, (w - pinX) / (naturalWidth - x)) : 0,
      );
    }),
  );
  // Whole dots inside every shot: a dot half over an edge blends the sky
  // with black, misses the key and prints as a hairline border.
  const dot = w / view.cols;
  const left = Math.ceil(Math.max(...shots.map(({ runner: [x] }) => pinX - x * scale)) / dot) * dot;
  const right =
    Math.floor(
      Math.min(...shots.map(({ runner: [x] }, index) => pinX + (images[index].naturalWidth - x) * scale)) / dot,
    ) * dot;

  return film(images, 760, view, (image, index) => {
    const { canvas, context } = surface(view, "#000");
    const title = layoutTitle(context, view, work.title, view.portrait ? 1 : 0.56);
    const { runner: [x, y], hud = 0 } = shots[index];
    const top = pinY - y * scale;
    context.save();
    context.beginPath();
    const clipTop = Math.ceil((top + hud * scale) / dot) * dot;
    context.rect(left, clipTop, right - left, h - clipTop);
    context.clip();
    context.drawImage(image, pinX - x * scale, top, image.naturalWidth * scale, image.naturalHeight * scale);
    context.restore();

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
      // Feathers the window's vertical edges into the stage.
      const feather = (right - left) * 0.14;
      for (const [from, to] of [[left, left + feather], [right, right - feather]]) {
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

// Lucide's outlines, drawn on their 24 unit grid.
const ICONS = {
  paperclip: [
    "M13.234 20.252 21 12.3",
    "m16 6-8.414 8.586a2 2 0 0 0 0 2.828 2 2 0 0 0 2.828 0l8.414-8.586a4 4 0 0 0 0-5.656 4 4 0 0 0-5.656 0l-8.415 8.585a6 6 0 1 0 8.486 8.486",
  ],
  mic: ["M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z", "M19 10v2a7 7 0 0 1-14 0v-2", "M12 19v3"],
  arrowUp: ["m5 12 7-7 7 7", "M12 19V5"],
};

function drawIcon(context: Context, paths: string[], x: number, y: number, size: number, color: string) {
  context.save();
  context.translate(x, y);
  context.scale(size / 24, size / 24);
  context.lineWidth = 2.8;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = color;
  for (const path of paths) context.stroke(new Path2D(path));
  context.restore();
}

// The assistant's empty chat, waiting for a question, printed on paper so
// it stands apart from the dark scenes either side. Flat mid-grey prints as
// one solid level, so the quiet parts stay crisp instead of breaking into dots.
function chat(view: Viewport, work: Work): Scene {
  const probe = surface(view, "#fff");
  const title = layoutTitle(probe.context, view, work.title);
  const band = Math.max(view.gutter, 24);
  const roomH = title.top - band * 2;
  const grey = "rgb(128,128,128)";
  const headingType = { weight: 600, track: -0.03 };
  const hintType = { weight: 600, track: -0.01 };

  const layout = (cardW: number) => {
    const pad = cardW * (view.portrait ? 0.07 : 0.055);
    const heading = cardW * (view.portrait ? 0.11 : 0.075);
    const hint = Math.max(view.compact ? 18 : 26, cardW * 0.036);
    const icon = Math.max(26, hint * 1.35);
    const send = icon * 1.7;
    const composerH = pad * 0.8 + hint + pad * 1.1 + send + pad * 0.5;
    const cardH = pad + heading * 0.9 + pad * 0.9 + composerH + pad * 0.6;
    return { cardW, pad, heading, hint, icon, send, composerH, cardH };
  };
  let card = layout(Math.min(view.width - view.gutter * 2, view.portrait ? Infinity : view.width * 0.56));
  if (card.cardH > roomH) card = layout((card.cardW * roomH) / card.cardH);
  const { cardW, pad, heading, hint, icon, send, composerH, cardH } = card;
  const x = (view.width - cardW) / 2;
  const y = band + (roomH - cardH) / 2;
  const inset = pad * 0.6;
  const composerX = x + inset;
  const composerY = y + pad + heading * 0.9 + pad * 0.9;
  const composerW = cardW - inset * 2;
  const textX = composerX + pad * 0.6;
  const hintTop = composerY + pad * 0.8;
  const iconsY = composerY + composerH - pad * 0.5 - send / 2;

  const plate = (caret: boolean) => {
    const { canvas, context } = surface(view, "#fff");
    context.fillStyle = "rgb(214,214,214)";
    context.beginPath();
    context.roundRect(x, y, cardW, cardH, pad * 1.1);
    context.fill();
    drawLine(context, view, "How can I help?", x + pad, y + pad + heading * ASCENT, heading, headingType, PRINTED_TONES);

    context.fillStyle = "#fff";
    context.beginPath();
    context.roundRect(composerX, composerY, composerW, composerH, pad * 0.7);
    context.fill();
    const caretW = Math.max(2, hint * 0.09);
    if (caret) {
      context.fillStyle = "#000";
      context.fillRect(textX, hintTop - hint * 0.08, caretW, hint * 1.16);
    }
    drawLine(context, view, "Ask about your documents", textX + caretW * 3, hintTop + hint * ASCENT, hint, hintType, [grey, grey]);

    drawIcon(context, ICONS.paperclip, textX - icon * 0.1, iconsY - icon / 2, icon, grey);
    drawIcon(context, ICONS.mic, textX + icon * 1.4, iconsY - icon / 2, icon, grey);
    const sendX = composerX + composerW - pad * 0.5 - send / 2;
    context.fillStyle = "#000";
    context.beginPath();
    context.arc(sendX, iconsY, send / 2, 0, Math.PI * 2);
    context.fill();
    drawIcon(context, ICONS.arrowUp, sendX - icon * 0.45, iconsY - icon * 0.45, icon * 0.9, "#fff");

    drawTitle(context, view, title, PRINTED_TONES);
    return { canvas, paper: true };
  };
  return { plates: [plate(true), plate(false)], interval: 530, hit: hitAll(view) };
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
      return flipbook(view, work, art.shots, images);
    case "chat":
      return chat(view, work);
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
