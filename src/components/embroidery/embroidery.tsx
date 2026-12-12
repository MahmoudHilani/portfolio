"use client";

import { useEffect, useRef } from "react";
import { ACROSS, random, weave, type Thread } from "./rau";

// The finished râu feeds slowly past, like cloth drawn through the hands.
// The rows are composed as the cloth arrives, so the stripe never repeats
// or restarts.
//
// Everything is drawn in "râu space": u runs across the stripe, w along it.
// Standing beside the text, w points down; lying along the bottom of a phone,
// the same drawing is transposed so w points right. A stitch of bare linen is
// left either side so the outermost stitches aren't cut off at the edge.

const CHUNK = 32;
const THICKNESS = ACROSS + 2;

// The cloth speeds up and slows down: every few rows it settles on a new
// pace, easing from one to the next. Seconds per row, for the `nth` row fed.
function pace(nth: number) {
  const stretch = 6;
  const from = Math.floor(nth / stretch);
  const along = (1 - Math.cos((Math.PI * (nth - from * stretch)) / stretch)) / 2;
  const [a, b] = [from, from + 1].map((index) => random(index * 7919 + 17)());
  return 0.45 + 1.1 * (a + (b - a) * along);
}

type Stitch = { x: number; thread: Thread };
type Pass = Stitch & { rising: boolean };

export function stitchesOf(line: string): Stitch[] {
  return [...line].flatMap((thread, x) => (thread === "." ? [] : [{ x: x + 1, thread: thread as Thread }]));
}

// A row is worked as a run of half stitches out, then crossed on the way back.
export function passesOf(line: string): Pass[] {
  const stitches = stitchesOf(line);
  return [
    ...stitches.map((stitch) => ({ ...stitch, rising: true })),
    ...stitches.reverse().map((stitch) => ({ ...stitch, rising: false })),
  ];
}

// Each thread is shaded as a cylinder (dark edges, a light crest), with plies
// twisting across it. Wool has a soft crest; metal thread a bright glint.
const THREADS: Record<Thread, { edge: string; body: string; crest: string; ply: string; glint: string }> = {
  r: { edge: "#5c0a17", body: "#a3122a", crest: "#d8566c", ply: "rgba(45,0,10,0.32)", glint: "rgba(255,225,230,0.16)" },
  k: { edge: "#050404", body: "#24201c", crest: "#5c554e", ply: "rgba(0,0,0,0.5)", glint: "rgba(255,255,255,0.1)" },
  g: { edge: "#6a4e1b", body: "#b48c3a", crest: "#f7e4a8", ply: "rgba(80,50,5,0.42)", glint: "rgba(255,250,220,0.6)" },
  e: { edge: "#0b4a2e", body: "#178a55", crest: "#5cc590", ply: "rgba(0,35,15,0.35)", glint: "rgba(225,255,235,0.18)" },
  w: { edge: "#a39b8a", body: "#ece6d8", crest: "#ffffff", ply: "rgba(90,80,60,0.25)", glint: "rgba(255,255,255,0.5)" },
  o: { edge: "#87390a", body: "#e2772a", crest: "#ffb57a", ply: "rgba(70,25,0,0.32)", glint: "rgba(255,240,225,0.2)" },
  c: { edge: "#b3a37f", body: "#f4ecda", crest: "#fffcf3", ply: "rgba(120,100,60,0.3)", glint: "rgba(255,255,255,0.7)" },
};

// A leg of thread lying along the x axis, centred on the origin: full in the
// middle and pinched at both ends, where it is pulled down through the cloth.
function strand(context: CanvasRenderingContext2D, length: number, half: number, end: number) {
  const l = length / 2;
  const pull = (8 * half - 2 * end) / 6;
  context.beginPath();
  context.moveTo(-l, -end);
  context.bezierCurveTo(-l * 0.35, -pull, l * 0.35, -pull, l, -end);
  context.arc(l, 0, end, -Math.PI / 2, Math.PI / 2);
  context.bezierCurveTo(l * 0.35, pull, -l * 0.35, pull, -l, end);
  context.arc(-l, 0, end, Math.PI / 2, (3 * Math.PI) / 2);
  context.closePath();
}

// One leg of a cross at row top `top`, from hole to hole across its cell,
// `drawn` of the way: a leg being sewn is pulled across from its first hole.
export function sew(
  context: CanvasRenderingContext2D,
  cell: number,
  ratio: number,
  { x, thread, rising }: Pass,
  top: number,
  drawn = 1,
) {
  const inset = cell * 0.07;
  const left = x * cell + inset;
  const right = (x + 1) * cell - inset;
  const upper = top + inset;
  const lower = top + cell - inset;
  const ends = rising ? [left, lower, right, upper] : [left, upper, right, lower];
  return stitch(context, cell, ratio, ends, thread, drawn);
}

// A length of thread lying on the linen from hole (x0, y0) to hole (x1, y1),
// as thick as a stitch `cell` wide.
export function stitch(
  context: CanvasRenderingContext2D,
  cell: number,
  ratio: number,
  [x0, y0, x1, y1]: number[],
  thread: Thread,
  drawn = 1,
) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const half = cell * 0.31;
  const colours = THREADS[thread];

  // The holes in the linen the thread goes through.
  context.fillStyle = "rgba(70,50,30,0.3)";
  for (const [hx, hy] of drawn < 1 ? [[x0, y0]] : [[x0, y0], [x1, y1]]) {
    context.beginPath();
    context.arc(hx, hy, cell * 0.07, 0, Math.PI * 2);
    context.fill();
  }

  context.save();
  context.translate((x0 + x1) / 2, (y0 + y1) / 2);
  context.rotate(Math.atan2(y1 - y0, x1 - x0));
  if (drawn < 1) {
    const front = -length / 2 + drawn * length;
    context.beginPath();
    context.rect(-length / 2 - cell, -cell, front + length / 2 + cell, 2 * cell);
    context.arc(front, 0, half, 0, Math.PI * 2);
    context.clip();
  }
  strand(context, length, half, cell * 0.14);

  // It lies on the cloth, or on the leg beneath it, and casts a soft shadow there.
  context.shadowColor = "rgba(50,32,15,0.38)";
  context.shadowBlur = cell * 0.2 * ratio;
  context.shadowOffsetX = cell * 0.05 * ratio;
  context.shadowOffsetY = cell * 0.08 * ratio;
  const round = context.createLinearGradient(0, -half, 0, half);
  round.addColorStop(0, colours.edge);
  round.addColorStop(0.26, colours.body);
  round.addColorStop(0.4, colours.crest);
  round.addColorStop(0.6, colours.body);
  round.addColorStop(1, colours.edge);
  context.fillStyle = round;
  context.fill();
  context.shadowColor = "transparent";

  // Plies twisting round the thread, each catching a little light on its crest.
  context.clip();
  const step = half * 0.9;
  context.lineCap = "round";
  for (const [style, width, from, to, shift] of [
    [colours.ply, half * 0.24, half, -half, 0],
    [colours.glint, half * 0.14, -half * 0.1, -half * 0.75, step * 0.45],
  ] as const) {
    context.strokeStyle = style;
    context.lineWidth = width;
    context.beginPath();
    for (let along = -length / 2 - half; along < length / 2 + half; along += step) {
      context.moveTo(along + shift - (from / half) * half * 0.6, from);
      context.lineTo(along + shift + half * 0.6 * (from > 0 ? 1 : 0.6), to);
    }
    context.stroke();
  }
  context.restore();
  return [x1, y1];
}

// A run of finished rows, with a row of overlap either end so stitches that
// spill past their cell aren't cut off where the chunks meet. As in real
// cross-stitch, every bottom leg goes down first and every top leg crosses
// it the same way, so where colours meet the top legs lie cleanly over.
function paintChunk(row: (index: number) => string, chunk: number, cell: number, ratio: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(THICKNESS * cell * ratio);
  canvas.height = Math.round((CHUNK + 2) * cell * ratio);
  const context = canvas.getContext("2d")!;
  context.scale(ratio, ratio);
  const first = chunk * CHUNK;
  const legs: [Pass, number][] = [];
  for (let index = Math.max(0, first - 1); index <= first + CHUNK; index += 1) {
    for (const pass of passesOf(row(index))) legs.push([pass, (index - first + 1) * cell]);
  }
  for (const rising of [true, false]) {
    for (const [pass, top] of legs) if (pass.rising === rising) sew(context, cell, ratio, pass, top);
  }
  return canvas;
}

export function Embroidery({ className }: { className?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = frame.current;
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!host || !surface || !context) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const row = weave(Math.floor(Math.random() * 2 ** 32));
    // Rows fed so far, and when the one coming through began.
    let rowsFed = 0;
    let rowBegan = performance.now();
    const chunks = new Map<number, HTMLCanvasElement>();
    let raf = 0;
    let visible = true;
    let setup: { cell: number; ratio: number; length: number; place: () => void } | null = null;

    const measure = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      const standing = height >= width;
      const cell = Math.max(4, Math.floor((standing ? width : height) / THICKNESS));
      const ratio = window.devicePixelRatio || 1;
      surface.width = Math.round(width * ratio);
      surface.height = Math.round(height * ratio);
      surface.style.width = `${width}px`;
      surface.style.height = `${height}px`;
      const margin = ((standing ? width : height) - THICKNESS * cell) / 2;
      if (setup?.cell !== cell || setup.ratio !== ratio) chunks.clear();
      setup = {
        cell,
        ratio,
        length: standing ? height : width,
        place: standing
          ? () => context.setTransform(ratio, 0, 0, ratio, margin * ratio, 0)
          : () => context.setTransform(0, ratio, ratio, 0, 0, margin * ratio),
      };
    };

    // Draws the chunks covering [from, to) along the stripe, `fed` pixels in.
    const lay = (cell: number, ratio: number, fed: number, from: number, to: number) => {
      const span = CHUNK * cell;
      for (let chunk = Math.max(0, Math.floor((fed + from) / span)); chunk * span - fed < to; chunk += 1) {
        let image = chunks.get(chunk);
        if (!image) {
          image = paintChunk(row, chunk, cell, ratio);
          chunks.set(chunk, image);
        }
        context.drawImage(image, 0, (chunk * CHUNK - 1) * cell - fed, THICKNESS * cell, (CHUNK + 2) * cell);
      }
    };

    const frameAt = (now: number) => {
      if (!setup) return;
      const { cell, ratio, length, place } = setup;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, surface.width, surface.height);
      place();

      while (!still && now - rowBegan >= pace(rowsFed) * 1000) {
        rowBegan += pace(rowsFed) * 1000;
        rowsFed += 1;
      }
      const progress = still ? 0 : Math.min(1, (now - rowBegan) / 1000 / pace(rowsFed));
      const fed = (rowsFed + progress) * cell;
      // Chunks scrolled past are gone for good.
      const passed = Math.floor(fed / (CHUNK * cell)) - 1;
      for (const chunk of chunks.keys()) if (chunk < passed) chunks.delete(chunk);
      lay(cell, ratio, fed, 0, length);
    };

    const loop = (now: number) => {
      frameAt(now);
      if (!still && visible) raf = requestAnimationFrame(loop);
    };

    measure();
    loop(performance.now());

    const resize = new ResizeObserver(() => {
      measure();
      frameAt(performance.now());
    });
    resize.observe(host);
    // Stop sewing while the stripe is scrolled out of view.
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible && !still) raf = requestAnimationFrame(loop);
    });
    sight.observe(host);
    return () => {
      resize.disconnect();
      sight.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={frame} className={className} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
