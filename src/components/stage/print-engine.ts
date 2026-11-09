// The whole site is printed by this one shader. Scenes are low-resolution tone
// images, one texel per printed dot; everything that moves is a change of
// which tones get pushed through the same ordered dither.

export const DOT_CSS_PIXELS = 2;

const INK = [17 / 255, 17 / 255, 15 / 255];
const PAPER = [240 / 255, 239 / 255, 233 / 255];

function bayerValues(size: number) {
  let matrix = [
    [0, 2],
    [3, 1],
  ];
  while (matrix.length < size) {
    const half = matrix.length;
    const next = Array.from({ length: half * 2 }, () =>
      new Array<number>(half * 2),
    );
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

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;

uniform sampler2D uFrom, uTo, uReveal, uRevealPrev;
uniform vec2 uCells, uOrigin, uDarkOrigin, uSwapOrigin, uPivot;
uniform vec3 uLight;
uniform float uMix, uIntro, uDark, uLit, uSwap, uPhase, uTurnFrom, uTurnTo;
uniform float uPaperFrom, uPaperTo, uPaperReveal, uPaperRevealPrev, uRadius, uLens, uShiftFrom, uShiftTo;
uniform vec3 uInk, uPaper;
out vec4 outColor;

const uint BAYER[64] = uint[64](${bayerValues(8).map((v) => `${v}u`).join(",")});

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 0 where the front has not reached, 1 behind it. Grows out of the origin.
float front(vec2 uv, vec2 origin, float progress, float aspect) {
  const float soft = .16;
  vec2 stretch = vec2(aspect, 1.);
  vec2 far = max(origin, 1. - origin) * stretch;
  float reach = distance(uv * stretch, origin * stretch) / length(far);
  float distanceAlong = reach * .86 + noise(uv * vec2(aspect, 1.) * 7.) * .14;
  return smoothstep(0., 1., clamp((progress * (1. + soft) - distanceAlong) / soft, 0., 1.));
}

vec3 turned(sampler2D tone, vec2 uv, float angle, float aspect) {
  if (angle == 0.) return texture(tone, uv).rgb;
  vec2 stretch = vec2(aspect, 1.);
  vec2 q = (uv - uPivot) * stretch;
  float c = cos(angle), s = sin(angle);
  q = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  return texture(tone, q / stretch + uPivot).rgb;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x, uCells.y - gl_FragCoord.y) / uCells;
  float aspect = uCells.x / uCells.y;
  vec2 stretch = vec2(aspect, 1.);

  vec2 toLight = (uv - uLight.xy) * stretch;
  float spot = exp(-dot(toLight, toLight) / (uRadius * uRadius)) * uLight.z;
  vec2 pinched = uv - (uv - uLight.xy) * spot * uLens;

  float t = front(uv, uOrigin, uMix, aspect);
  vec3 tone = mix(
    turned(uFrom, pinched + vec2(0., uShiftFrom), uTurnFrom, aspect),
    turned(uTo, pinched + vec2(0., uShiftTo), uTurnTo, aspect),
    t
  );
  float paper = mix(uPaperFrom, uPaperTo, t);

  // The moving front is lit from behind as it passes.
  float rim = 4. * t * (1. - t);
  tone += rim * (paper > .5 ? -.2 : .24);

  tone *= front(uv, vec2(.5, .42), uIntro, aspect);
  float dark = front(uv, uDarkOrigin, uDark, aspect);
  tone *= 1. - dark;
  paper *= 1. - dark;

  float swap = front(uv, uSwapOrigin, uSwap, aspect);
  float lit = front(uv, vec2(.5), uLit, aspect);
  tone += mix(texture(uRevealPrev, uv).rgb, texture(uReveal, uv).rgb, swap) * lit;
  paper = max(paper, mix(uPaperRevealPrev, uPaperReveal, swap) * lit);

  // The light lifts what is already on the dark stage. Paper stays blank.
  float luminance = dot(tone, vec3(.2126, .7152, .0722));
  if (paper <= .5) tone += spot * .3 * luminance;

  uvec2 cell = uvec2(gl_FragCoord.xy);
  float threshold = (float(BAYER[(cell.y % 8u) * 8u + cell.x % 8u]) + .5) / 64.;
  uint index = cell.y * uint(uCells.x) + cell.x;
  float grain = (float((index * 17u + uint(uPhase) * 31u) % 23u) / 22. - .5) * .045;

  // A dead zone at both ends keeps paper and ink pure, so empty space is
  // actually empty rather than a sprinkle of stray lowest-threshold dots.
  vec3 settled = clamp((tone - .012) / .976, 0., 1.);
  vec3 textured = smoothstep(vec3(0.), vec3(.04), settled) * (1. - smoothstep(vec3(.96), vec3(1.), settled));
  // Flat mid-grey lands exactly on the middle ink level; grain would speck it.
  textured *= smoothstep(vec3(.006), vec3(.03), abs(settled - .5));
  vec3 scaled = clamp(settled + grain * textured, 0., 1.) * 2.;
  vec3 whole = floor(scaled);
  vec3 level = min(vec3(2.), whole + step(threshold, scaled - whole)) / 2.;
  outColor = vec4(uInk + (uPaper - uInk) * level, 1.);
}`;

export type Frame = {
  from: string;
  to: string;
  mix: number;
  origin: readonly [number, number];
  intro: number;
  dark: number;
  darkOrigin: readonly [number, number];
  lit: number;
  reveal: string;
  revealPrev: string;
  swap: number;
  swapOrigin: readonly [number, number];
  light: readonly [number, number, number];
  radius: number;
  lens: number;
  phase: number;
  turnFrom: number;
  turnTo: number;
  shiftFrom: number;
  shiftTo: number;
  pivot: readonly [number, number];
};

type Plate = { texture: WebGLTexture; paper: boolean };

export class PrintEngine {
  private readonly gl: WebGL2RenderingContext;
  private readonly plates = new Map<string, Plate>();
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();

  static create(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
    });
    return gl ? new PrintEngine(gl) : null;
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not allocate a shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed");
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Program failed");
    }
    gl.useProgram(program);

    const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let index = 0; index < uniformCount; index += 1) {
      const name = gl.getActiveUniform(program, index)?.name;
      if (name) this.uniforms.set(name, gl.getUniformLocation(program, name));
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    gl.uniform3fv(this.at("uInk"), INK);
    gl.uniform3fv(this.at("uPaper"), PAPER);
    ["uFrom", "uTo", "uReveal", "uRevealPrev"].forEach((name, unit) =>
      gl.uniform1i(this.at(name), unit),
    );

    const black = document.createElement("canvas");
    black.width = black.height = 1;
    this.upload("black", black, false);
  }

  private at(name: string) {
    return this.uniforms.get(name) ?? null;
  }

  resize(cols: number, rows: number) {
    const { gl } = this;
    gl.canvas.width = cols;
    gl.canvas.height = rows;
    gl.viewport(0, 0, cols, rows);
    gl.uniform2f(this.at("uCells"), cols, rows);
  }

  upload(key: string, source: HTMLCanvasElement, paper: boolean) {
    const { gl } = this;
    const texture = this.plates.get(key)?.texture ?? gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.plates.set(key, { texture, paper });
  }

  draw(frame: Frame) {
    const { gl } = this;
    const bound = [frame.from, frame.to, frame.reveal, frame.revealPrev].map(
      (key) => this.plates.get(key) ?? this.plates.get("black")!,
    );
    bound.forEach((plate, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, plate.texture);
    });
    const [from, to, reveal, revealPrev] = bound;

    gl.uniform1f(this.at("uPaperFrom"), from.paper ? 1 : 0);
    gl.uniform1f(this.at("uPaperTo"), to.paper ? 1 : 0);
    gl.uniform1f(this.at("uPaperReveal"), reveal.paper ? 1 : 0);
    gl.uniform1f(this.at("uPaperRevealPrev"), revealPrev.paper ? 1 : 0);

    gl.uniform1f(this.at("uMix"), frame.mix);
    gl.uniform1f(this.at("uIntro"), frame.intro);
    gl.uniform1f(this.at("uDark"), frame.dark);
    gl.uniform1f(this.at("uLit"), frame.lit);
    gl.uniform1f(this.at("uSwap"), frame.swap);
    gl.uniform1f(this.at("uPhase"), frame.phase);
    gl.uniform1f(this.at("uRadius"), frame.radius);
    gl.uniform1f(this.at("uLens"), frame.lens);
    gl.uniform1f(this.at("uTurnFrom"), frame.turnFrom);
    gl.uniform1f(this.at("uTurnTo"), frame.turnTo);
    gl.uniform1f(this.at("uShiftFrom"), frame.shiftFrom);
    gl.uniform1f(this.at("uShiftTo"), frame.shiftTo);
    gl.uniform2fv(this.at("uOrigin"), frame.origin);
    gl.uniform2fv(this.at("uDarkOrigin"), frame.darkOrigin);
    gl.uniform2fv(this.at("uSwapOrigin"), frame.swapOrigin);
    gl.uniform2fv(this.at("uPivot"), frame.pivot);
    gl.uniform3fv(this.at("uLight"), frame.light);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
