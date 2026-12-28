// Draws the black hole and the ring of smoke around it (see
// black-hole.astro).
import { tilt } from "./black-hole-orbit";
import { createPainter, randomLookup, smokeLookup } from "./void-gl";

export type HoleLayout = {
  // The canvas, in CSS pixels.
  width: number;
  height: number;
  // The middle of the hole within it, and its radius.
  x: number;
  y: number;
  radius: number;
  // How flat its ring looks, from 0 to 1.
  flatness: number;
  // Canvas pixels per CSS pixel.
  scale: number;
};

// Everything here is measured in radii of the hole.
const holeShader = `
precision highp float;
uniform vec2 canvas, middle;
uniform float radius, flatness, time, ink;
${smokeLookup}
${randomLookup}

// Around the hole once is one repeat of the smoke, so there is no seam.
float around(vec2 p) { return atan(p.y, p.x) / 6.28318 * 16.0; }

void main() {
  vec2 p = (vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y) - middle) / radius;
  float r = length(p);

  // The hole, with an edge that licks outwards a little.
  float lick = (smoke(vec2(around(p) * 4.0, r * 7.0 - time * 1.1)).r - 0.5)
    * 0.07 * smoothstep(0.8, 1.05, r);
  float hole = smoothstep(-0.012, 0.012, 1.0 + lick - r);

  // The ring: streaks of smoke on their way around, thicker further in.
  float c = cos(${tilt});
  float s = sin(${tilt});
  vec2 q = mat2(c, -s, s, c) * p;
  float front = step(0.0, q.y);
  q.y /= flatness;
  float d = length(q);
  float t = around(q);
  float streaks = smoke(vec2(t + d * 2.6 - time * 0.35, d * 4.5)).r * 0.42
    + smoke(vec2(t * 2.0 + d * 5.0 - time * 0.8, d * 13.0)).g * 0.36
    + smoke(vec2(t * 3.0 + d * 7.0 - time * 1.1, d * 30.0)).r * 0.26;
  float ring = smoothstep(1.2, 1.42, d) * smoothstep(3.7, 1.5, d)
    * smoothstep(0.42, 0.72, streaks)
    * (0.35 + 0.65 * smoothstep(3.4, 1.4, d));
  float halo = mix(
    smoothstep(0.16, 0.0, abs(r - 1.0)) * 0.25,
    0.75 * exp(-max(r - 1.0, 0.0) * 11.0) + 0.12 * exp(-max(r - 1.0, 0.0) * 2.5),
    ink);
  float page = max(ring, halo);

  // The hole is black in both themes, with a few stars in it. In front of it
  // the ring is always light.
  vec2 sky = p * 5.4;
  vec2 cell = floor(sky);
  float pick = random(cell);
  vec2 star = fract(sky) - 0.5
    - 0.36 * (vec2(random(cell + 3.0), random(cell + 7.0)) * 2.0 - 1.0);
  float stars = (1.0 - front) * step(0.7, pick)
    * (0.35 + 0.65 * fract(pick * 17.0)) * 0.6
    * smoothstep(0.05 + 0.05 * fract(pick * 31.0), 0.0, length(star));
  float inside = max(front * ring, stars);

  gl_FragColor = vec4(vec3(mix(ink * page, inside, hole)), mix(page, 1.0, hole));
}`;

export async function createBlackHole(canvas: HTMLCanvasElement) {
  const painter = await createPainter(canvas, { hole: holeShader });
  if (!painter) return null;
  const { programs, noise } = painter;

  let layout: HoleLayout | null = null;
  let dark = false;
  // The smoke's noise is far from its edge here.
  let time = 20;

  const draw = () => {
    if (!layout) return;
    const { x, y, radius, flatness, scale } = layout;

    programs.hole.use();
    programs.hole.setTexture("noise", 0, noise);
    programs.hole.set("canvas", canvas.width, canvas.height);
    programs.hole.set("middle", x * scale, y * scale);
    programs.hole.set("radius", radius * scale);
    programs.hole.set("flatness", flatness);
    programs.hole.set("time", time);
    programs.hole.set("ink", dark ? 1 : 0);
    painter.drawOnCanvas();
  };

  return {
    configure: (next: HoleLayout) => {
      layout = next;
      painter.resize(next.width, next.height, next.scale);
      draw();
    },
    setDark: (next: boolean) => {
      dark = next;
      draw();
    },
    // Moves the smoke on by some seconds and draws it.
    advance: (seconds: number) => {
      time += seconds;
      draw();
    },
  };
}

export type BlackHole = NonNullable<
  Awaited<ReturnType<typeof createBlackHole>>
>;
