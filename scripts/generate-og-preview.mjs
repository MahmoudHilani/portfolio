// Generates public/og-preview.gif (animated) and public/og-preview.png (static
// frame 0) using the same portrait tone curve, 1850 manicule, playgrnd.tools
// terrain, and 8x8 Bayer ordered dither shader as the live site.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORTRAIT_SRC = path.join(ROOT, "public/portrait-hero-wide.webp");
const TERRAIN_SRC = path.join(ROOT, "public/footer-terrain.webp");
const MANICULE_SRC = path.join(ROOT, "public/manicule.svg");
const OUT_GIF = path.join(ROOT, "public/og-preview.gif");
const OUT_PNG = path.join(ROOT, "public/og-preview.png");

const WIDTH = 1200;
const HEIGHT = 630;
const DOT_SIZE = 2; // matches DOT_CSS_PIXELS in print-engine.ts
const COLS = WIDTH / DOT_SIZE;
const ROWS = HEIGHT / DOT_SIZE;

// 48 impressions x 150 ms = 7.2 s seamless loop, matching SHIMMER_MS in theatre.tsx.
const FRAMES = 48;
const FRAMERATE = "20/3"; // 150 ms per frame (15 centiseconds in GIF)
const CONTOUR_BANDS = 12;

// Stop-motion double-tap offset (in dots away from the face); rests extended on frame 0.
const HAND_TAP = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  2, 4, 2, 0, 2, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0,
];

const INK = [17, 17, 15];
const PAPER = [240, 239, 233];

function bayerValues(size) {
  let matrix = [
    [0, 2],
    [3, 1],
  ];
  while (matrix.length < size) {
    const half = matrix.length;
    const next = Array.from({ length: half * 2 }, () => new Array(half * 2));
    for (let y = 0; y < half; y += 1) {
      for (let x = 0; x < half; x += 1) {
        const value = matrix[y][x] * 4;
        next[y][x] = value;
        next[y][x + half] = value + 2;
        next[y + half][x] = value + 3;
        next[y + half][x + half] = value + 1;
      }
    }
    matrix = next;
  }
  return matrix.flat();
}

const BAYER = bayerValues(8);

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function evalStops(stops, p) {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i += 1) {
    if (p <= stops[i][0]) {
      const [p0, a0] = stops[i - 1];
      const [p1, a1] = stops[i];
      return a0 + ((a1 - a0) * (p - p0)) / (p1 - p0);
    }
  }
  return stops[stops.length - 1][1];
}

// Three-pass separable box blur (~Gaussian) for smooth silhouette moats and height fields.
function blurField(input, width, height, radius) {
  const src = Float32Array.from(input);
  const tmp = new Float32Array(input.length);
  const span = 2 * radius + 1;

  for (let pass = 0; pass < 3; pass += 1) {
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * width;
      let acc = 0;
      for (let x = -radius; x <= radius; x += 1) {
        acc += src[rowOffset + clamp(x, 0, width - 1)];
      }
      for (let x = 0; x < width; x += 1) {
        tmp[rowOffset + x] = acc / span;
        acc +=
          src[rowOffset + clamp(x + radius + 1, 0, width - 1)] -
          src[rowOffset + clamp(x - radius, 0, width - 1)];
      }
    }
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let y = -radius; y <= radius; y += 1) {
        acc += tmp[clamp(y, 0, height - 1) * width + x];
      }
      for (let y = 0; y < height; y += 1) {
        src[y * width + x] = acc / span;
        acc +=
          tmp[clamp(y + radius + 1, 0, height - 1) * width + x] -
          tmp[clamp(y - radius, 0, height - 1) * width + x];
      }
    }
  }
  return src;
}

async function buildPortraitPlate() {
  const { width: srcW, height: srcH } = await sharp(PORTRAIT_SRC).metadata();
  const sourceRatio = srcW / srcH;
  const targetRatio = COLS / ROWS;

  let cropW = srcW;
  let cropH = srcH;
  if (sourceRatio > targetRatio) cropW = cropH * targetRatio;
  else cropH = cropW / targetRatio;

  // Desktop zoom and vertical focus from paintHero() in painters.ts.
  const zoom = 1.16;
  const focusY = 0.43;
  cropW /= zoom;
  cropH /= zoom;

  const { data } = await sharp(PORTRAIT_SRC)
    .extract({
      left: Math.round((srcW - cropW) / 2),
      top: Math.round((srcH - cropH) * focusY),
      width: Math.round(cropW),
      height: Math.round(cropH),
    })
    .resize(COLS, ROWS, { kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const plate = new Float32Array(COLS * ROWS * 3);
  const silhouette = new Float32Array(COLS * ROWS);
  const hStops = [
    [0, 0.67],
    [0.32, 0],
    [0.68, 0],
    [1, 0.6],
  ];
  const vStops = [
    [0, 0.81],
    [0.28, 0],
    [0.69, 0],
    [1, 0.87],
  ];

  for (let y = 0; y < ROWS; y += 1) {
    const vAlpha = evalStops(vStops, (y + 0.5) / ROWS);
    for (let x = 0; x < COLS; x += 1) {
      const idx = (y * COLS + x) * 3;
      const luma =
        (data[idx] * 0.2126 + data[idx + 1] * 0.7152 + data[idx + 2] * 0.0722) /
        255;
      silhouette[y * COLS + x] = smoothstep(0.035, 0.09, luma);
      if (luma < 0.04) continue;

      const tone = (Math.pow(luma, 0.68) * 0.94 - 0.5) * 1.12 + 0.518;
      const hAlpha = evalStops(hStops, (x + 0.5) / COLS);
      const shadeMul = (1 - hAlpha) * (1 - vAlpha);

      for (let c = 0; c < 3; c += 1) {
        const chroma = (data[idx + c] / 255 - luma) * 1.6;
        plate[idx + c] = 0.88 * clamp(tone + chroma, 0, 1) * shadeMul;
      }
    }
  }

  // Dark moat around the portrait silhouette so the terrain never collides with hair or shoulders.
  const grown = blurField(silhouette, COLS, ROWS, 7);
  const halo = new Float32Array(COLS * ROWS);
  for (let i = 0; i < halo.length; i += 1) {
    halo[i] = Math.max(silhouette[i], smoothstep(0.02, 0.22, grown[i]));
  }

  return { plate, halo };
}

async function buildTerrainField() {
  // Overscan by ~12% so flow displacement stays inside the texture cleanly.
  const width = 720;
  const height = 378;
  const { data } = await sharp(TERRAIN_SRC)
    .resize(width, height, {
      fit: "cover",
      position: "centre",
      kernel: sharp.kernel.lanczos3,
    })
    .blur(1.2)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const color = new Float32Array(width * height * 3);
  const luma = new Float32Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 3] / 255;
    const g = data[i * 3 + 1] / 255;
    const b = data[i * 3 + 2] / 255;
    color[i * 3] = r;
    color[i * 3 + 1] = g;
    color[i * 3 + 2] = b;
    luma[i] = r * 0.2126 + g * 0.7152 + b * 0.0722;
  }

  // Heavily smoothed height field so topographic contours stay crisp rather than speckling.
  const heightField = blurField(luma, width, height, 5);
  return { color, heightField, width, height };
}

function sampleTerrain(terrain, u, v, out) {
  const reflect = (q) => {
    const abs = Math.abs(q);
    return abs > 1 ? 2 - abs : abs;
  };
  const fx = clamp(reflect(u * 0.9) * terrain.width - 0.5, 0, terrain.width - 1.001);
  const fy = clamp(
    reflect(v * 0.9 + 0.05) * terrain.height - 0.5,
    0,
    terrain.height - 1.001,
  );
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;

  const w = terrain.width;
  const i00 = y0 * w + x0;
  const i10 = i00 + 1;
  const i01 = i00 + w;
  const i11 = i01 + 1;

  for (let c = 0; c < 3; c += 1) {
    const top = terrain.color[i00 * 3 + c] * (1 - tx) + terrain.color[i10 * 3 + c] * tx;
    const bot = terrain.color[i01 * 3 + c] * (1 - tx) + terrain.color[i11 * 3 + c] * tx;
    out[c] = top * (1 - ty) + bot * ty;
  }
  const hTop = terrain.heightField[i00] * (1 - tx) + terrain.heightField[i10] * tx;
  const hBot = terrain.heightField[i01] * (1 - tx) + terrain.heightField[i11] * tx;
  out[3] = hTop * (1 - ty) + hBot * ty;
}

async function buildManicule() {
  const width = 150; // 300 px wide at 2 px/dot
  const height = Math.round(width / (3860 / 2150));
  const svg = fs
    .readFileSync(MANICULE_SRC, "utf8")
    .replace('fill="currentColor"', 'fill="#000"');
  const { data } = await sharp(Buffer.from(svg), { density: 72 })
    .resize(width, height)
    .flop() // mirror horizontally to point left toward the portrait
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const alpha = new Float32Array(width * height);
  for (let i = 0; i < alpha.length; i += 1) {
    alpha[i] = data[i * 4 + 3] / 255;
  }
  return { alpha, width, height };
}

function renderFrame(index, portrait, terrain, manicule) {
  const t = index / FRAMES;
  const tau = Math.PI * 2;
  const phase = index % 4;

  // Mirrored manicule tucked in the right margin (60 px gutter), finger at eye line.
  const handX = COLS - 30 - manicule.width + HAND_TAP[index % HAND_TAP.length];
  const handY = 122;

  // Soft knockout behind the hand so terrain contours never tangle with the engraving.
  const handMask = new Float32Array(COLS * ROWS);
  for (let y = 0; y < manicule.height; y += 1) {
    const py = y + handY;
    if (py < 0 || py >= ROWS) continue;
    for (let x = 0; x < manicule.width; x += 1) {
      const px = x + handX;
      if (px >= 0 && px < COLS) {
        handMask[py * COLS + px] = manicule.alpha[y * manicule.width + x];
      }
    }
  }
  const handKnockout = blurField(handMask, COLS, ROWS, 4);

  const sampled = new Float32Array(COLS * ROWS * 4);
  const contourField = new Float32Array(COLS * ROWS);
  const tmpSample = [0, 0, 0, 0];

  for (let row = 0; row < ROWS; row += 1) {
    const v = (row + 0.5) / ROWS;
    for (let col = 0; col < COLS; col += 1) {
      const u = (col + 0.5) / COLS;
      const k = row * COLS + col;
      const wu =
        u +
        0.018 * Math.sin(tau * (t + 1.7 * v)) +
        0.009 * Math.sin(tau * (2 * t + 3.1 * v + 0.3));
      const wv =
        v +
        0.022 * Math.cos(tau * (t + 1.3 * u)) +
        0.008 * Math.sin(tau * (-2 * t + 2.7 * u));

      sampleTerrain(terrain, wu, wv, tmpSample);
      sampled[k * 4] = tmpSample[0];
      sampled[k * 4 + 1] = tmpSample[1];
      sampled[k * 4 + 2] = tmpSample[2];
      sampled[k * 4 + 3] = tmpSample[3];
      // +t radiates every contour band outward by one full step per loop.
      contourField[k] = Math.pow(tmpSample[3], 0.5) * CONTOUR_BANDS + t;
    }
  }

  const tone = new Float32Array(COLS * ROWS * 3);
  for (let row = 0; row < ROWS; row += 1) {
    const v = (row + 0.5) / ROWS;
    for (let col = 0; col < COLS; col += 1) {
      const u = (col + 0.5) / COLS;
      const k = row * COLS + col;
      const k3 = k * 3;
      const k4 = k * 4;

      const sr = sampled[k4];
      const sg = sampled[k4 + 1];
      const sb = sampled[k4 + 2];
      const sh = sampled[k4 + 3];
      const lum = sr * 0.2126 + sg * 0.7152 + sb * 0.0722;

      // Empty ellipse around the portrait; corners carry full terrain strength.
      const ex = (u - 0.5) / 0.36;
      const ey = (v - 0.7) / 0.8;
      let weight = smoothstep(0.62, 1.05, Math.hypot(ex, ey));

      // Calm the bottom-left corner where X overlays the "Mahmoud's portfolio" badge.
      weight *=
        1 -
        0.65 *
          smoothstep(0.12, 0.0, Math.max(u - 0.3, 0)) *
          smoothstep(0.8, 0.92, v);
      weight *=
        (1 - portrait.halo[k]) * (1 - smoothstep(0.02, 0.25, handKnockout[k]));

      // Gradient-normalised topographic hairlines (~1.5 dots wide everywhere).
      const h = contourField[k];
      const frac = h - Math.floor(h);
      const gx =
        (contourField[row * COLS + Math.min(col + 1, COLS - 1)] -
          contourField[row * COLS + Math.max(col - 1, 0)]) /
        2;
      const gy =
        (contourField[Math.min(row + 1, ROWS - 1) * COLS + col] -
          contourField[Math.max(row - 1, 0) * COLS + col]) /
        2;
      const dist = Math.min(frac, 1 - frac) / Math.max(Math.hypot(gx, gy), 1e-4);
      const onLine = 1 - smoothstep(0.5, 1.1, dist);

      const lift = 0.9 * smoothstep(0.1, 0.7, lum);
      const glow = lift * 0.82;
      const inGlow = smoothstep(0.1, 0.3, glow);
      const carve = 1 - onLine * 0.8 * inGlow;
      const surveyLine =
        onLine * 0.26 * (1 - inGlow) * smoothstep(0.03, 0.07, sh);

      for (let c = 0; c < 3; c += 1) {
        const ch = sampled[k4 + c];
        const terrainTone =
          (clamp(ch * 1.05, 0, 1) * glow * carve + surveyLine) * weight;
        // Even portrait key, capped at 0.90 so no region blows out to solid paper.
        const portraitTone = Math.min(0.9, Math.pow(portrait.plate[k3 + c], 0.86));
        tone[k3 + c] = portraitTone + terrainTone;
      }
    }
  }

  // Composite the mirrored manicule as a white-line engraving over ink.
  for (let y = 0; y < manicule.height; y += 1) {
    const py = y + handY;
    if (py < 0 || py >= ROWS) continue;
    for (let x = 0; x < manicule.width; x += 1) {
      const px = x + handX;
      if (px < 0 || px >= COLS) continue;
      const a = Math.pow(manicule.alpha[y * manicule.width + x], 0.55) * 0.9;
      if (a <= 0) continue;
      const k3 = (py * COLS + px) * 3;
      for (let c = 0; c < 3; c += 1) {
        tone[k3 + c] = tone[k3 + c] * (1 - a) + a;
      }
    }
  }

  // Push the composed plate through the exact PrintEngine 8x8 Bayer dither shader.
  const rgb = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let row = 0; row < ROWS; row += 1) {
    const cellY = ROWS - 1 - row; // WebGL bottom-up gl_FragCoord.y
    for (let col = 0; col < COLS; col += 1) {
      const threshold = (BAYER[(cellY & 7) * 8 + (col & 7)] + 0.5) / 64;
      const cellIdx = cellY * COLS + col;
      const grain = (((cellIdx * 17 + phase * 31) % 23) / 22 - 0.5) * 0.045;
      const k3 = (row * COLS + col) * 3;

      let outR = 0;
      let outG = 0;
      let outB = 0;
      for (let c = 0; c < 3; c += 1) {
        const settled = clamp((tone[k3 + c] - 0.012) / 0.976, 0, 1);
        let textured =
          smoothstep(0, 0.04, settled) * (1 - smoothstep(0.96, 1, settled));
        textured *= smoothstep(0.006, 0.03, Math.abs(settled - 0.5));
        const scaled = clamp(settled + grain * textured, 0, 1) * 2;
        const whole = Math.floor(scaled);
        const level =
          Math.min(2, whole + (scaled - whole >= threshold ? 1 : 0)) / 2;
        const val = Math.round(INK[c] + (PAPER[c] - INK[c]) * level);
        if (c === 0) outR = val;
        else if (c === 1) outG = val;
        else outB = val;
      }

      for (let dy = 0; dy < DOT_SIZE; dy += 1) {
        const base = ((row * DOT_SIZE + dy) * WIDTH + col * DOT_SIZE) * 3;
        for (let dx = 0; dx < DOT_SIZE; dx += 1) {
          const p = base + dx * 3;
          rgb[p] = outR;
          rgb[p + 1] = outG;
          rgb[p + 2] = outB;
        }
      }
    }
  }
  return rgb;
}

const [portrait, terrain, manicule] = await Promise.all([
  buildPortraitPlate(),
  buildTerrainField(),
  buildManicule(),
]);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "og-preview-"));

try {
  for (let i = 0; i < FRAMES; i += 1) {
    const rgb = renderFrame(i, portrait, terrain, manicule);
    const framePath = path.join(
      tmpDir,
      `frame_${String(i).padStart(3, "0")}.png`,
    );
    await sharp(rgb, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
      .png({ compressionLevel: 9 })
      .toFile(framePath);

    if (i === 0) {
      fs.copyFileSync(framePath, OUT_PNG);
    }
  }

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-framerate",
      FRAMERATE,
      "-i",
      path.join(tmpDir, "frame_%03d.png"),
      "-filter_complex",
      "[0:v]split[s0][s1];[s0]palettegen=max_colors=32:stats_mode=full:reserve_transparent=1[p];[s1][p]paletteuse=dither=none:diff_mode=rectangle",
      "-loop",
      "0",
      OUT_GIF,
    ],
    { stdio: "pipe" },
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(
  `Wrote ${path.relative(ROOT, OUT_GIF)} (${(fs.statSync(OUT_GIF).size / 1024).toFixed(1)} KB)`,
);
console.log(
  `Wrote ${path.relative(ROOT, OUT_PNG)} (${(fs.statSync(OUT_PNG).size / 1024).toFixed(1)} KB)`,
);
