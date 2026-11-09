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
  touch: boolean;
  // Height hidden behind collapsible browser toolbars.
  hiddenBottom: number;
  font: string;
};

export type Rect = { x: number; y: number; w: number; h: number };

export type Painting = {
  canvas: HTMLCanvasElement;
  paper: boolean;
  hit?: Rect;
};

export type HandPainting = Painting & {
  tip: readonly [number, number];
  pivot: readonly [number, number];
};

export type Assets = {
  portrait: HTMLImageElement;
  hand: HTMLImageElement;
  terrain: HTMLImageElement;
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

export type Treat = "sky" | "invert" | "white";

export function surface(view: Viewport, background?: string): Surface {
  const canvas = document.createElement("canvas");
  canvas.width = view.cols;
  canvas.height = view.rows;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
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

export function paintHero(view: Viewport, { portrait }: Assets): Painting {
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

const HAND_ASPECT = 3860 / 2150;

function inkTheHand(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  const printed = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < printed.data.length; i += 4) {
    // Thickens the fine hatching so it survives being cut down to dots.
    const tone = 255 * (1 - Math.pow(printed.data[i + 3] / 255, 0.55));
    printed.data[i] = printed.data[i + 1] = printed.data[i + 2] = tone;
    printed.data[i + 3] = 255;
  }
  context.putImageData(printed, 0, 0);
}

// Upright phones have the height for it: the hand hangs from the top and
// points down at the caption.
function paintHandDown(view: Viewport, hand: HTMLImageElement): HandPainting {
  const { canvas, context } = surface(view);
  const handAcross = Math.min(
    view.width - view.gutter * 2,
    (view.height - 190) / HAND_ASPECT,
  );
  const handLength = handAcross * HAND_ASPECT;
  const x = (view.width - handAcross) / 2;
  const y = 62;

  context.save();
  context.translate(x + handAcross, y);
  context.rotate(Math.PI / 2);
  context.drawImage(hand, 0, 0, handLength, handAcross);
  context.restore();
  inkTheHand(context, canvas);

  return {
    canvas,
    paper: true,
    tip: [x + handAcross * 0.857, y + handLength * 0.99],
    pivot: [x + handAcross * 0.5, y + handLength * 0.16],
  };
}

export function paintHand(view: Viewport, { hand }: Assets): HandPainting {
  const { canvas, context } = surface(view);
  const handW = Math.min(
    view.width - view.gutter * 2 - 64,
    view.height * 1.3,
  );
  const handH = handW / HAND_ASPECT;
  const x = view.gutter;
  const y = (view.height - handH) / 2;

  if (view.portrait) return paintHandDown(view, hand);

  context.drawImage(hand, x, y, handW, handH);
  inkTheHand(context, canvas);

  return {
    canvas,
    paper: true,
    tip: [x + handW * 0.99, y + handH * 0.143],
    pivot: [x + handW * 0.16, y + handH * 0.5],
  };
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

const POSTER_CONTRAST = 1.3;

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

export function glowHeight(view: Viewport) {
  return Math.min(320, Math.max(150, view.width * 0.2));
}

export function paintContact(view: Viewport, { terrain }: Assets): Painting {
  const { canvas, context } = surface(view, "#000");
  const { width: w, height: h, gutter } = view;

  const glow = glowHeight(view);
  const light = document.createElement("canvas");
  light.width = canvas.width;
  light.height = canvas.height;
  const lightContext = light.getContext("2d")!;
  lightContext.scale(view.cols / w, view.rows / h);
  drawImageCover(lightContext, terrain, 0, h - glow, w, glow, 1, 1);
  lightContext.globalCompositeOperation = "destination-in";
  const fade = lightContext.createLinearGradient(0, h - glow, 0, h - glow * 0.3);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,1)");
  lightContext.fillStyle = fade;
  lightContext.fillRect(0, h - glow, w, glow);
  context.drawImage(light, 0, 0, w, h);

  if (view.portrait) {
    const lines = ["Email", "me"];
    const leading = 0.9;
    const room = h - glow - 58 - 112;
    const fitted = fitSize(context, view, lines, DISPLAY_TYPE, w - gutter * 2, room, leading);
    const blockH = lines.length * fitted * leading;
    const top = 58 + (room - blockH) / 2;
    lines.forEach((line, index) => {
      drawLine(context, view, line, gutter, top + index * fitted * leading + fitted * ASCENT, fitted, DISPLAY_TYPE, LIT_TONES);
    });
    const arrow = fitted * 0.72;
    drawArrow(context, w - gutter - arrow, top + blockH - arrow - fitted * 0.08, arrow);
    return { canvas, paper: false, hit: { x: gutter, y: top, w: w - gutter * 2, h: blockH } };
  }

  const size = view.compact ? w * 0.19 : Math.min(w * 0.215, h * 0.48);
  const arrow = view.compact ? w * 0.16 : Math.min(170, Math.max(64, w * 0.1));
  const blockH = size * 0.9;
  const top = (h - glow - blockH) / 2 + (view.compact ? 0 : 8);
  drawLine(
    context,
    view,
    "Email me",
    gutter,
    top + size * ASCENT,
    size,
    DISPLAY_TYPE,
    LIT_TONES,
  );

  const arrowX = w - gutter - arrow;
  const arrowY = top + blockH - arrow - size * 0.08;
  drawArrow(context, arrowX, arrowY, arrow);

  return {
    canvas,
    paper: false,
    hit: { x: gutter, y: top, w: w - gutter * 2, h: blockH },
  };
}

function paintCentredType(
  view: Viewport,
  lines: string[],
  background: string,
  type: Type,
  tones: readonly [string, string],
  paper: boolean,
  maxShare = 0.62,
) {
  const { canvas, context } = surface(view, background);
  const leading = 0.94;
  const size = fitSize(
    context,
    view,
    lines,
    type,
    view.width - view.gutter * 2,
    view.height * maxShare,
    leading,
  );

  const blockH = lines.length * size * leading;
  const top = (view.height - view.hiddenBottom - blockH) / 2;
  lines.forEach((line, index) => {
    drawLine(
      context,
      view,
      line,
      view.gutter,
      top + index * size * leading + size * ASCENT,
      size,
      type,
      tones,
    );
  });
  return { canvas, paper, context, size, top, blockH };
}

export function paintStatement(view: Viewport, lines: string[]): Painting {
  const { canvas, paper } = paintCentredType(
    view,
    lines,
    "#000",
    DISPLAY_TYPE,
    LIT_TONES,
    false,
    0.66,
  );
  return { canvas, paper };
}

// Unity's flat sky would flood the stage with mid-grey dots, so it is keyed
// out and the level floats on the page.
const SKY_TOLERANCE = 14;

// The sky is the most common flat mid-grey in the frame, wherever it falls.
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

function plate(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return {
    canvas,
    context: canvas.getContext("2d", { willReadFrequently: true })!,
  };
}

function develop(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  treat: Treat | undefined,
  background: number,
  mono: boolean,
) {
  const printed = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = printed;
  const sky = treat === "sky" ? findSky(data) : null;

  for (let i = 0; i < data.length; i += 4) {
    const luma = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
    const isSky =
      sky &&
      Math.abs(data[i] - sky[0]) < SKY_TOLERANCE &&
      Math.abs(data[i + 1] - sky[1]) < SKY_TOLERANCE &&
      Math.abs(data[i + 2] - sky[2]) < SKY_TOLERANCE;

    if (isSky) {
      data[i] = data[i + 1] = data[i + 2] = background;
    } else if (treat === "invert") {
      // Thin chart lines would vanish between the dots without the lift.
      data[i] = data[i + 1] = data[i + 2] = 255 * Math.pow(1 - luma / 255, 0.55);
    } else if (treat === "white" && Math.min(data[i], data[i + 1], data[i + 2]) > 232) {
      data[i] = data[i + 1] = data[i + 2] = 0;
    } else if (mono) {
      const toned = (luma - 127.5) * POSTER_CONTRAST + 127.5;
      data[i] = data[i + 1] = data[i + 2] = toned;
    }
  }
  context.putImageData(printed, 0, 0);
}

// Figures are shown whole; screens and stills fill the stage in a single ink,
// shaded where the 12px text sits.
export function paintPrint(
  view: Viewport,
  image: HTMLImageElement,
  treat?: Treat,
): Painting {
  const { canvas, context } = surface(view, "#000");
  const { width: w, height: h } = view;
  const live = h - view.hiddenBottom;

  if (!treat || treat === "sky") {
    const scale = Math.max(w / image.naturalWidth, live / image.naturalHeight);
    const drawnW = image.naturalWidth * scale;
    const drawnH = image.naturalHeight * scale;
    context.drawImage(image, (w - drawnW) / 2, (live - drawnH) / 2, drawnW, drawnH);
    develop(context, canvas, treat, 0, true);
    const edge = view.portrait ? 230 : 150;
    for (const [from, to] of [[0, 110], [live, live - edge]]) {
      const shade = context.createLinearGradient(0, from, 0, to);
      shade.addColorStop(0.62, "rgba(0,0,0,1)");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = shade;
      context.fillRect(0, Math.min(from, to), w, Math.abs(to - from));
    }
    return { canvas, paper: false };
  }

  const areaTop = 52;
  const areaH = live - areaTop - (view.portrait ? 150 : 104);
  const fit = Math.min(w / image.naturalWidth, areaH / image.naturalHeight);
  const frameW = image.naturalWidth * fit;
  const frameH = image.naturalHeight * fit;

  const developed = plate((frameW * view.cols) / w, (frameH * view.rows) / h);
  developed.context.drawImage(image, 0, 0, developed.canvas.width, developed.canvas.height);
  develop(developed.context, developed.canvas, treat, 0, false);
  context.drawImage(developed.canvas, (w - frameW) / 2, areaTop + (areaH - frameH) / 2, frameW, frameH);

  return { canvas, paper: false };
}

const MINIMUM_TYPED_SIZE = 56;

// The source being typed: ink on paper, with the lights up.
export function paintTyping(
  view: Viewport,
  source: string,
  caretOn: boolean,
): Painting {
  const { canvas, context } = surface(view, "#fff");
  const usable = view.width - view.gutter * 2;
  const caretEms = 0.42;
  const ceiling = view.height * (view.touch ? 0.2 : 0.42);

  let shown = source;
  let widthEms = widthInEms(context, view, shown, INK_TYPE);
  // Long programs keep their end in view, like a terminal.
  while (
    shown.length > 1 &&
    (widthEms + caretEms) * MINIMUM_TYPED_SIZE > usable
  ) {
    shown = shown.slice(1);
    widthEms = widthInEms(context, view, shown, INK_TYPE);
  }

  const size = Math.min(ceiling, usable / (widthEms + caretEms));
  // On touch screens the keyboard takes the lower half.
  const top = view.touch ? 92 : (view.height - view.hiddenBottom - size) / 2;
  const baseline = top + size * ASCENT;
  drawLine(context, view, shown, view.gutter, baseline, size, INK_TYPE, PRINTED_TONES);
  if (caretOn) {
    context.fillStyle = "#000";
    context.fillRect(
      view.gutter + widthEms * size + size * 0.06,
      baseline - size * 0.72,
      size * 0.3,
      size * 0.76,
    );
  }
  return { canvas, paper: true };
}

export function paintResult(view: Viewport, text: string): Painting {
  const { canvas, paper } = paintCentredType(
    view,
    text.split("\n"),
    "#000",
    DISPLAY_TYPE,
    LIT_TONES,
    false,
    0.7,
  );
  return { canvas, paper };
}
