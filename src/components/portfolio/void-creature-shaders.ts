// The shaders behind void-creature-engine.ts.

export const vertexShader = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

// How many cells of noise fit across the noise texture before it repeats.
const noiseCells = "16.0";

// Smoke-like noise, drawn once into a texture that repeats seamlessly. The
// flames look it up more than twenty times per pixel, which would be far too
// much to work out again each time.
export const noiseShader = `
precision highp float;
uniform float side;

float random(vec2 cell, float seed) {
  vec2 p = fract(cell * vec2(0.12334, 0.45621) + seed);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y * 95.43);
}

float cloud(vec2 p, float cells, float seed) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(random(mod(cell, cells), seed),
        random(mod(cell + vec2(1.0, 0.0), cells), seed), f.x),
    mix(random(mod(cell + vec2(0.0, 1.0), cells), seed),
        random(mod(cell + vec2(1.0, 1.0), cells), seed), f.x),
    f.y);
}

float smoke(vec2 p, float seed) {
  float cells = ${noiseCells};
  float sum = 0.0;
  float weight = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    sum += weight * cloud(p * cells, cells, seed + float(octave) * 0.17);
    cells *= 2.0;
    weight *= 0.5;
  }
  return sum / 0.9375;
}

void main() {
  vec2 p = gl_FragCoord.xy / side;
  gl_FragColor = vec4(smoke(p, 0.31), smoke(p, 0.73), 0.0, 1.0);
}`;

const smokeLookup = `
uniform sampler2D noise;
vec2 smoke(vec2 p) { return texture2D(noise, p / ${noiseCells}).rg; }`;

// One step of the tear: everything torn so far drifts up like a flame and
// heals a little, and the pointer's path since the last step is torn anew.
export const tearShader = `
precision highp float;
uniform sampler2D previous;
uniform float side, aspect, time, radius, strength;
uniform vec2 from, to;
${smokeLookup}

void main() {
  vec2 uv = gl_FragCoord.xy / side;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec2 drift = vec2(
    (smoke(p * 6.0 - vec2(0.0, time * 0.7)).r - 0.5) * 0.009,
    0.0022 + 0.003 * smoke(p * 8.0 - time * 0.8).g);
  float torn = texture2D(previous, uv - drift).r * 0.976 - 0.003;

  vec2 path = to - from;
  float along = clamp(dot(p - from, path) / max(dot(path, path), 1e-5), 0.0, 1.0);
  float gap = length(p - from - path * along);
  torn = max(torn, strength * smoothstep(radius, radius * 0.25, gap));
  gl_FragColor = vec4(torn, torn, torn, 1.0);
}`;

// The creature itself. Positions named uv are in its picture, from the top
// left (0, 0) to the bottom right (1, 1); the canvas is larger than that.
export const creatureShader = `
precision highp float;
uniform sampler2D art, tear;
uniform vec2 canvas, origin, look;
uniform float size, time, awake, heat, ink;
${smokeLookup}

const vec2 face = vec2(0.512, 0.289);

float shape(vec2 uv) { return texture2D(art, clamp(uv, 0.0, 1.0)).a; }

float random(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y);
  vec2 uv = (pixel - origin) / size;

  // It leans towards the pointer from the waist up, and the face turns.
  float upper = 1.0 - smoothstep(0.25, 0.95, uv.y);
  uv -= look * vec2(0.03 * upper * upper, 0.008 * upper);
  vec2 toFace = uv - face;
  uv -= look * 0.01 * exp(-dot(toFace, toFace) / 0.0032);

  // The outline burns, mostly at the crown, the arms and the lower end. The
  // face holds still, so it stays recognisable.
  float calm = smoothstep(0.04, 0.075, length(uv - face));
  float sides = smoothstep(0.03, 0.26, abs(uv.x - 0.51));
  float crown = smoothstep(0.27, 0.1, uv.y);
  float tail = smoothstep(0.6, 0.82, uv.y);
  float sway = (0.003 + 0.021 * max(sides, max(crown * 1.15, tail)))
    * (1.0 + 0.45 * heat) * calm * awake;
  vec2 bend = vec2(
    smoke(vec2(uv.x * 8.0, uv.y * 6.0 + time * 0.95)).r,
    smoke(vec2(uv.x * 7.0 + 9.0, uv.y * 7.0 + time * 1.15)).g) - 0.5;
  vec2 bent = uv + bend * sway * 2.0;

  float body = shape(bent);
  float wisps = 0.0;
  // Each pixel looks at slightly different distances. At the same ones, thin
  // lines would show up as a row of copies instead of as smoke.
  float grain = random(gl_FragCoord.xy);
  for (int i = 0; i < 16; i++) {
    float far = (float(i) + grain) / 16.0;
    vec2 below = vec2(
      (smoke(vec2(uv.x * 6.0 + far * 2.0, uv.y * 5.0 + time * 0.65)).r - 0.5) * 0.2 * far,
      far * (0.09 + 0.04 * heat));
    wisps += shape(bent + below) * (1.0 - far) * (1.0 - far);
  }
  float ragged = smoothstep(0.42, 0.72, smoke(vec2(uv.x * 13.0, uv.y * 7.0 + time * 1.35)).g);
  wisps = min(1.0, wisps * 0.27) * ragged * calm * (0.55 + 0.3 * heat) * awake;
  float creature = body + wisps * (1.0 - body);

  // A slow glow from the eyes and the mouth.
  vec2 left = uv - vec2(0.486, 0.279);
  vec2 right = uv - vec2(0.538, 0.277);
  vec2 mouth = (uv - vec2(0.512, 0.306)) * vec2(0.6, 1.0);
  float glow = exp(-dot(left, left) / 0.00016) + exp(-dot(right, right) / 0.00016)
    + 0.7 * exp(-dot(mouth, mouth) / 0.00014);
  creature *= 1.0 - min(0.9, 0.4 * glow * (0.7 + 0.2 * sin(time * 1.4) + 0.5 * heat)) * awake;

  // A few embers on their way up.
  vec2 grid = uv * vec2(19.0, 10.0);
  float column = floor(grid.x);
  grid.y += time * (0.35 + 0.35 * random(vec2(column, 3.0))) + random(vec2(column, 7.0)) * 10.0;
  float chance = random(floor(grid));
  vec2 spot = vec2(0.5 + 0.34 * sin(time * (0.4 + chance) + chance * 40.0), 0.5);
  float near = smoothstep(0.42, 0.08, abs(uv.x - 0.51))
    * smoothstep(-0.05, 0.2, uv.y) * smoothstep(1.05, 0.7, uv.y);
  float ember = step(0.66, chance) * near * (0.4 + 0.5 * chance) * awake
    * smoothstep(0.05, 0.0, length((fract(grid) - spot) * vec2(0.53, 1.0)));
  float page = max(creature, ember);

  // Where the page is torn, the other theme shows: the same creature in the
  // opposite colour, in a black void with stars or in an empty white one.
  vec2 across = gl_FragCoord.xy / canvas;
  vec2 q = gl_FragCoord.xy / size;
  // It stays around the creature, clear of the title beside it.
  vec2 place = (pixel - origin) / size;
  float torn = texture2D(tear, across).r
    * smoothstep(1.0, 0.66, length((place - vec2(0.514, 0.46)) / vec2(0.41, 0.56)));
  torn += (smoke(vec2(q.x * 19.0, q.y * 11.0 - time * 1.3)).r - 0.5) * 0.9 * smoothstep(0.0, 0.25, torn);
  float open = smoothstep(0.40, 0.425, torn);
  float singed = smoothstep(0.27, 0.41, torn) * 0.45;

  vec2 sky = q * 26.0 - look * 0.35;
  vec2 cell = floor(sky);
  float pick = random(cell);
  vec2 star = fract(sky) - 0.5 - 0.36 * (vec2(random(cell + 3.0), random(cell + 7.0)) * 2.0 - 1.0);
  float stars = (1.0 - ink) * step(0.72, pick) * (0.35 + 0.65 * fract(pick * 17.0))
    * smoothstep(0.045 + 0.05 * fract(pick * 31.0), 0.0, length(star));
  float beyond = mix(ink, 1.0 - ink, max(creature, stars * (1.0 - creature)));

  page = max(page, singed);
  gl_FragColor = vec4(vec3(mix(ink * page, beyond, open)), mix(page, 1.0, open));
}`;
