// The whole site is printed by this one shader. Scenes are low-resolution tone
// images, one texel per printed dot, pushed through the same ordered dither.

export const DOT_CSS_PIXELS = 2;

export const INK = [17 / 255, 17 / 255, 15 / 255];
export const PAPER = [240 / 255, 239 / 255, 233 / 255];

export function bayerValues(size: number) {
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

uniform sampler2D uPlate;
uniform vec2 uCells, uOrigin;
uniform vec3 uLight;
uniform float uIntro, uLens, uPhase;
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

void main() {
  vec2 uv = vec2(gl_FragCoord.x, uCells.y - gl_FragCoord.y) / uCells;
  float aspect = uCells.x / uCells.y;

  vec2 toLight = (uv - uLight.xy) * vec2(aspect, 1.);
  float spot = exp(-dot(toLight, toLight) / .04) * uLight.z;
  vec3 tone = texture(uPlate, uv - (uv - uLight.xy) * spot * uLens).rgb;
  // The reveal's noise is the costliest part of the print; once it has
  // played there is nothing left to reveal.
  if (uIntro < 1.) tone *= front(uv, uOrigin, uIntro, aspect);

  // The light lifts what is already on the dark stage.
  tone += spot * .3 * dot(tone, vec3(.2126, .7152, .0722));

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

type Frame = {
  plate: string;
  intro: number;
  // x and y in the scene, then strength.
  light: readonly [number, number, number];
  lens: number;
  phase: number;
  // Where the reveal grows from, as a fraction of the scene. Defaults to just above centre.
  origin?: readonly [number, number];
};

export class PrintEngine {
  private readonly gl: WebGL2RenderingContext;
  private readonly textures = new Map<string, WebGLTexture>();
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();

  // Prints into `canvas`, or offscreen for scenes that copy the result.
  static create(canvas = document.createElement("canvas")) {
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
    gl.uniform1i(this.at("uPlate"), 0);
    gl.uniform2f(this.at("uOrigin"), 0.5, 0.42);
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

  upload(key: string, source: HTMLCanvasElement) {
    const { gl } = this;
    const texture = this.textures.get(key) ?? gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(key, texture);
  }

  get canvas() {
    return this.gl.canvas as HTMLCanvasElement;
  }

  has(key: string) {
    return this.textures.has(key);
  }

  draw(frame: Frame) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.get(frame.plate) ?? null);
    gl.uniform1f(this.at("uIntro"), frame.intro);
    gl.uniform3fv(this.at("uLight"), frame.light);
    gl.uniform1f(this.at("uLens"), frame.lens);
    gl.uniform1f(this.at("uPhase"), frame.phase);
    if (frame.origin) gl.uniform2fv(this.at("uOrigin"), frame.origin);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
