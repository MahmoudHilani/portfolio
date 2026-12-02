// Each painter draws one scene as a tone image at printing resolution. Tone
// runs from 0 (ink) to 1 (paper); the print engine does the rest.

export type Viewport = {
  width: number;
  height: number;
  cols: number;
  rows: number;
  gutter: number;
  compact: boolean;
  // A phone held upright: type stacks a word per line and images are tall.
  portrait: boolean;
  font: string;
};

export type Rect = { x: number; y: number; w: number; h: number };

export type Painting = {
  canvas: HTMLCanvasElement;
  paper: boolean;
  hit?: Rect;
};

type Surface = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
};

type Type = { weight: number; track: number };

// Glyphs are set at this size and scaled so the optical-size axis stays on its
// display cut at every viewport, which keeps widths proportional.
const SET_SIZE = 200;
export const ASCENT = 0.82;

export const INK_TYPE: Type = { weight: 500, track: -0.04 };
export const DISPLAY_TYPE: Type = { weight: 700, track: -0.03 };

export const LIT_TONES = ["rgb(255,255,255)", "rgb(107,107,107)"] as const;
export const PRINTED_TONES = ["rgb(0,0,0)", "rgb(66,66,66)"] as const;

// A `live` surface is redrawn every frame and never read back, so it stays
// on the GPU; the others are painted once, often pixel by pixel.
export function surface(view: Viewport, background?: string, live = false): Surface {
  const canvas = document.createElement("canvas");
  canvas.width = view.cols;
  canvas.height = view.rows;
  const context = canvas.getContext("2d", { willReadFrequently: !live })!;
  context.scale(view.cols / view.width, view.rows / view.height);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, view.width, view.height);
  }
  return { canvas, context };
}

function setFont(
  context: CanvasRenderingContext2D,
  view: Viewport,
  { weight, track }: Type,
) {
  context.font = `${weight} ${SET_SIZE}px ${view.font}`;
  context.letterSpacing = `${SET_SIZE * track}px`;
}

export function widthInEms(
  context: CanvasRenderingContext2D,
  view: Viewport,
  text: string,
  type: Type,
) {
  setFont(context, view, type);
  return context.measureText(text).width / SET_SIZE;
}

export function drawLine(
  context: CanvasRenderingContext2D,
  view: Viewport,
  text: string,
  x: number,
  baseline: number,
  size: number,
  type: Type,
  [top, bottom]: readonly [string, string],
) {
  context.save();
  context.translate(x, baseline);
  context.scale(size / SET_SIZE, size / SET_SIZE);
  setFont(context, view, type);
  const fill = context.createLinearGradient(0, -SET_SIZE * 0.74, 0, 0);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);
  context.fillStyle = fill;
  context.textBaseline = "alphabetic";
  context.fillText(text, 0, 0);
  context.restore();
}

export function fitSize(
  context: CanvasRenderingContext2D,
  view: Viewport,
  lines: string[],
  type: Type,
  maxWidth: number,
  maxHeight: number,
  leading: number,
) {
  const widest = Math.max(
    0.01,
    ...lines.map((line) => widthInEms(context, view, line, type)),
  );
  return Math.min(maxWidth / widest, maxHeight / (lines.length * leading));
}

function drawImageCover(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
  focusY = 0.5,
) {
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  const targetRatio = w / h;
  let cropW = image.naturalWidth;
  let cropH = image.naturalHeight;
  if (sourceRatio > targetRatio) cropW = cropH * targetRatio;
  else cropH = cropW / targetRatio;
  cropW /= zoom;
  cropH /= zoom;
  context.drawImage(
    image,
    (image.naturalWidth - cropW) / 2,
    (image.naturalHeight - cropH) * focusY,
    cropW,
    cropH,
    x,
    y,
    w,
    h,
  );
}

// Lifts the hair out of the shadows and keeps a little of the photo's colour,
// as the tone curve the portrait has always been printed with.
function developPortrait(pixels: Uint8ClampedArray) {
  for (let i = 0; i < pixels.length; i += 4) {
    const luma =
      (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722) /
      255;
    if (luma < 0.04) {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
      continue;
    }
    const tone = (Math.pow(luma, 0.68) * 0.94 - 0.5) * 1.12 + 0.518;
    for (let channel = 0; channel < 3; channel += 1) {
      const chroma = (pixels[i + channel] / 255 - luma) * 1.6;
      pixels[i + channel] = 255 * 0.88 * Math.min(1, Math.max(0, tone + chroma));
    }
  }
}

export function paintHero(view: Viewport, portrait: HTMLImageElement): Painting {
  const { canvas, context } = surface(view, "#000");
  const { width: w, height: h } = view;

  drawImageCover(context, portrait, 0, 0, w, h, w / h > 1.15 ? 1.16 : 1.04, 0.43);
  const developed = context.getImageData(0, 0, canvas.width, canvas.height);
  developPortrait(developed.data);
  context.putImageData(developed, 0, 0);

  const shade = (
    x1: number,
    y1: number,
    stops: readonly (readonly [number, number])[],
  ) => {
    const gradient = context.createLinearGradient(0, 0, x1, y1);
    for (const [at, alpha] of stops) {
      gradient.addColorStop(at, `rgba(0,0,0,${alpha})`);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, w, h);
  };
  if (!view.compact) {
    shade(w, 0, [[0, 0.67], [0.32, 0], [0.68, 0], [1, 0.6]]);
    shade(0, h, [[0, 0.81], [0.28, 0], [0.69, 0], [1, 0.87]]);
  } else {
    shade(0, h, [[0, 0.9], [0.25, 0], [0.64, 0], [1, 0.95]]);
  }

  if (view.compact) {
    const type = { weight: 600, track: -0.02 };
    const size = Math.min(w * 0.205, h * 0.13);
    const top = 58;
    drawLine(context, view, "Mahmoud", 18, top + size * ASCENT, size, type, LIT_TONES);
    const large = size * 1.86;
    drawLine(context, view, "Hilani", 18, top + size * 0.84 + large * ASCENT, large, type, LIT_TONES);
  } else {
    const type = { weight: 700, track: -0.035 };
    const size = Math.max(88, Math.min(w * 0.154, h * 0.34));
    const top = 90 + h * 0.02;
    drawLine(context, view, "Mahmoud", view.gutter, top + size * ASCENT, size, type, LIT_TONES);
    const hilani = widthInEms(context, view, "Hilani", type) * size;
    drawLine(
      context,
      view,
      "Hilani",
      w - view.gutter - hilani - size * 0.06,
      top + size * 0.86 + size * ASCENT,
      size,
      type,
      LIT_TONES,
    );
  }

  return { canvas, paper: false };
}

// Every way of breaking the words into lines, widest type first decided by
// the caller: a long title may fit better on two lines than on one or three.
export function lineBreaks(words: string[]): string[][] {
  if (words.length === 1) return [[words[0]]];
  return lineBreaks(words.slice(1)).flatMap((rest) => [
    [words[0], ...rest],
    [`${words[0]} ${rest[0]}`, ...rest.slice(1)],
  ]);
}

function traceArrow(context: CanvasRenderingContext2D) {
  context.beginPath();
  context.moveTo(0, -0.028);
  context.lineTo(0.66, -0.058);
  context.quadraticCurveTo(0.6, -0.2, 0.48, -0.37);
  context.quadraticCurveTo(0.78, -0.15, 1, 0);
  context.quadraticCurveTo(0.78, 0.15, 0.48, 0.37);
  context.quadraticCurveTo(0.6, 0.2, 0.66, 0.058);
  context.lineTo(0, 0.028);
  context.closePath();
}

function drawArrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
) {
  context.save();
  context.translate(x, y + size);
  context.rotate(-Math.PI / 4);
  context.scale(size * Math.SQRT2, size * Math.SQRT2);
  const shaft = context.createLinearGradient(0, 0, 1, 0);
  shaft.addColorStop(0, "rgb(77,77,77)");
  shaft.addColorStop(1, "rgb(255,255,255)");
  context.fillStyle = shaft;
  traceArrow(context);
  context.fill();
  context.restore();
}

function glowHeight(view: Viewport) {
  return Math.min(320, Math.max(150, view.width * 0.2));
}

export type Contact = {
  canvas: HTMLCanvasElement;
  hit: Rect;
  live: (now: number) => HTMLCanvasElement;
};

// The glow churns: two copies of the terrain drift past each other, one
// mirrored, and the brighter of the two shows. It fades out again at the
// very bottom, so wherever the page ends, under a toolbar or not, the light
// sinks into the ink instead of being cut off.
export function paintContact(view: Viewport, terrain: HTMLImageElement): Contact {
  const { canvas, context } = surface(view, "#000", true);
  const type = surface(view);
  const light = surface(view, undefined, true);
  const { width: w, height: h, gutter } = view;
  const glow = glowHeight(view);

  const drift = (now: number, mirrored: boolean) => {
    const zoom = 1.35;
    const cropH = Math.min(terrain.naturalHeight, (terrain.naturalWidth * glow) / w) / zoom;
    const cropW = (cropH * w) / glow;
    const along = Math.sin(now * 0.00009 + (mirrored ? 2 : 0));
    const down = Math.sin(now * 0.00013 + (mirrored ? 0.5 : 1.5));
    const x = (terrain.naturalWidth - cropW) * (0.5 + 0.5 * along);
    const y = (terrain.naturalHeight - cropH) * (0.75 + 0.25 * down);
    const lightContext = light.context;
    lightContext.save();
    if (mirrored) {
      lightContext.translate(w, 0);
      lightContext.scale(-1, 1);
    }
    lightContext.drawImage(terrain, x, y, cropW, cropH, 0, h - glow, w, glow);
    lightContext.restore();
  };

  const fade = light.context.createLinearGradient(0, h - glow, 0, h);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.4, "rgba(0,0,0,1)");
  fade.addColorStop(0.8, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");

  const paint = (now: number) => {
    const lightContext = light.context;
    lightContext.globalCompositeOperation = "source-over";
    lightContext.clearRect(0, 0, w, h);
    drift(now, false);
    lightContext.globalCompositeOperation = "lighten";
    drift(now, true);
    lightContext.globalCompositeOperation = "destination-in";
    lightContext.fillStyle = fade;
    lightContext.fillRect(0, h - glow, w, glow);

    context.fillStyle = "#000";
    context.fillRect(0, 0, w, h);
    context.drawImage(light.canvas, 0, 0, w, h);
    context.drawImage(type.canvas, 0, 0, w, h);
    return canvas;
  };

  let hit: Rect;
  if (view.portrait) {
    const lines = ["Email", "me"];
    const leading = 0.9;
    const room = h - glow - 58 - 112;
    const fitted = fitSize(type.context, view, lines, DISPLAY_TYPE, w - gutter * 2, room, leading);
    const blockH = lines.length * fitted * leading;
    const top = 58 + (room - blockH) / 2;
    lines.forEach((line, index) => {
      drawLine(type.context, view, line, gutter, top + index * fitted * leading + fitted * ASCENT, fitted, DISPLAY_TYPE, LIT_TONES);
    });
    const arrow = fitted * 0.72;
    drawArrow(type.context, w - gutter - arrow, top + blockH - arrow - fitted * 0.08, arrow);
    hit = { x: gutter, y: top, w: w - gutter * 2, h: blockH };
  } else {
    const size = view.compact ? w * 0.19 : Math.min(w * 0.215, h * 0.48);
    const arrow = view.compact ? w * 0.16 : Math.min(170, Math.max(64, w * 0.1));
    const blockH = size * 0.9;
    const top = (h - glow - blockH) / 2 + (view.compact ? 0 : 8);
    drawLine(type.context, view, "Email me", gutter, top + size * ASCENT, size, DISPLAY_TYPE, LIT_TONES);
    drawArrow(type.context, w - gutter - arrow, top + blockH - arrow - size * 0.08, arrow);
    hit = { x: gutter, y: top, w: w - gutter * 2, h: blockH };
  }

  paint(0);
  return { canvas, hit, live: paint };
}

// Unity's flat sky would flood the stage with mid-grey dots, so it is keyed
// out: the most common flat mid-grey in the frame, wherever it falls.
export function findSky(data: Uint8ClampedArray) {
  const counts = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const grey = Math.abs(r - g) < 6 && Math.abs(g - b) < 6;
    if (!grey || r < 90 || r > 205) continue;
    const key = (r << 16) | (g << 8) | b;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let sky = -1;
  let most = data.length / 4 / 40; // A sliver of grey isn't sky.
  for (const [key, count] of counts) {
    if (count > most) {
      most = count;
      sky = key;
    }
  }
  return sky < 0 ? null : ([sky >> 16, (sky >> 8) & 255, sky & 255] as const);
}
