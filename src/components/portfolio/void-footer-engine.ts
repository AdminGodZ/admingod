// Draws the footer's black void: the page burns away along its top edge, and
// below that there are only stars (see void-footer.astro).
import { approach, createPainter, randomLookup, smokeLookup } from "./void-gl";

export type FooterLayout = {
  // The canvas, in CSS pixels.
  width: number;
  height: number;
  // How far down the page burns, on average.
  edge: number;
  // Where the text at the bottom starts. There are no stars behind it.
  text: number;
  // Canvas pixels per CSS pixel.
  scale: number;
};

type Point = { x: number; y: number };

// Everything here is measured in CSS pixels.
const footerShader = `
precision highp float;
uniform vec2 canvas, pointer;
uniform float scale, edge, text, swell, time, near, ink;
${smokeLookup}
${randomLookup}

float stars(vec2 p) {
  vec2 sky = p / 40.0;
  vec2 cell = floor(sky);
  float pick = random(cell);
  vec2 spot = fract(sky) - 0.5
    - 0.36 * (vec2(random(cell + 3.0), random(cell + 7.0)) * 2.0 - 1.0);
  return step(0.7, pick) * (0.35 + 0.65 * fract(pick * 17.0))
    * smoothstep(0.04 + 0.05 * fract(pick * 31.0), 0.0, length(spot));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, canvas.y - gl_FragCoord.y) / scale;
  float sky = stars(p) * 0.9 * smoothstep(text + 10.0, text - 50.0, p.y);

  // Most of the canvas is far below the edge, where nothing burns.
  if (p.y > edge + 170.0) {
    gl_FragColor = vec4(vec3(sky), 1.0);
    return;
  }

  // The edge: slow swells, and flames in two sizes that stretch upwards. It
  // reaches a little for a pointer above it.
  float reach = 34.0 * near * exp(-pow((p.x - pointer.x) / 170.0, 2.0))
    * smoothstep(edge * 2.6, edge * 0.8, pointer.y);
  float big = (smoke(vec2(p.x / 210.0, time * 0.16)).r - 0.5) * 120.0;
  float mid = (smoke(vec2(p.x / 46.0, p.y / 150.0 + time * 0.55)).g - 0.5) * 130.0;
  float fine = (smoke(vec2(p.x / 15.0, p.y / 80.0 + time * 0.9)).r - 0.5) * 60.0;
  float below = p.y - edge + reach + (big + mid + fine) * swell;
  float open = smoothstep(-1.2, 1.2, below);

  // On a white page the edge is singed, on a black one it glows.
  float singed = mix(
    smoothstep(-26.0, 0.0, below) * 0.32,
    0.85 * exp(min(below, 0.0) / 9.0) + 0.2 * exp(min(below, 0.0) / 42.0),
    ink);

  // Embers on their way up from it.
  vec2 grid = p / vec2(38.0, 76.0);
  float column = floor(grid.x);
  grid.y += time * (0.3 + 0.3 * random(vec2(column, 3.0)))
    + random(vec2(column, 7.0)) * 10.0;
  float chance = random(floor(grid));
  vec2 spot = vec2(0.5 + 0.3 * sin(time * (0.4 + chance) + chance * 40.0), 0.5);
  float ember = step(0.72, chance) * (0.4 + 0.5 * chance)
    * smoothstep(0.05, 0.0, length((fract(grid) - spot) * vec2(0.5, 1.0)))
    * smoothstep(edge - 150.0, edge - 10.0, p.y);

  float page = max(singed, ember);
  gl_FragColor = vec4(vec3(mix(ink * page, sky, open)), mix(page, 1.0, open));
}`;

export async function createFooterVoid(canvas: HTMLCanvasElement) {
  const painter = await createPainter(canvas, { footer: footerShader });
  if (!painter) return null;
  const { programs, noise } = painter;

  let layout: FooterLayout | null = null;
  let dark = false;
  // The smoke's noise is far from its edge here.
  let time = 28;
  let target: Point | null = null;
  let pointer: Point = { x: 0, y: 0 };
  let near = 0;

  const draw = () => {
    if (!layout) return;

    programs.footer.use();
    programs.footer.setTexture("noise", 0, noise);
    programs.footer.set("canvas", canvas.width, canvas.height);
    programs.footer.set("scale", layout.scale);
    programs.footer.set("edge", layout.edge);
    programs.footer.set("text", layout.text);
    // Lower flames on a narrow screen, where they would look like mountains.
    programs.footer.set(
      "swell",
      Math.min(1, Math.max(0.55, layout.width / 1100)),
    );
    programs.footer.set("pointer", pointer.x, pointer.y);
    programs.footer.set("near", near);
    programs.footer.set("time", time);
    programs.footer.set("ink", dark ? 1 : 0);
    painter.drawOnCanvas();
  };

  return {
    configure: (next: FooterLayout) => {
      layout = next;
      painter.resize(next.width, next.height, next.scale);
      draw();
    },
    setDark: (next: boolean) => {
      dark = next;
      draw();
    },
    // In CSS pixels from the canvas's top left corner.
    point: (at: Point | null) => {
      if (at && near < 0.02) pointer = at;
      target = at;
    },
    // Moves everything on by some seconds and draws it.
    advance: (seconds: number) => {
      time += seconds;
      near = approach(near, target ? 1 : 0, 4, seconds);
      if (target) {
        pointer = {
          x: approach(pointer.x, target.x, 9, seconds),
          y: approach(pointer.y, target.y, 9, seconds),
        };
      }
      draw();
    },
  };
}

export type FooterVoid = NonNullable<
  Awaited<ReturnType<typeof createFooterVoid>>
>;
