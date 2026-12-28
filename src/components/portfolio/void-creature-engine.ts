// Draws the hero's logo as a living creature: its outline burns, it leans
// towards the pointer, and where the pointer rests on it the page tears open
// onto the other theme (see void-creature.astro for when that happens).
//
// The first frame looks exactly like the still logo, so the canvas can take
// the picture's place unnoticed, and the flames then rise over a second.

import { creatureShader, tearShader } from "./void-creature-shaders";
import { approach, createPainter } from "./void-gl";

export type CreatureLayout = {
  // The canvas, in CSS pixels.
  width: number;
  height: number;
  // The logo's square within it.
  x: number;
  y: number;
  size: number;
  // Canvas pixels per CSS pixel.
  scale: number;
};

type Point = { x: number; y: number };

const tearSide = 256;
// The tear moves on in steps of the same length on every screen.
const stepSeconds = 1 / 60;
const maxSteps = 4;
const wakeSeconds = 1.6;
// How long a press keeps tearing.
const pressSeconds = 0.55;
// The page tears under a pointer slower than this, in logo sizes a second. A
// faster one is on its way to somewhere else.
const lingerSpeed = 0.7;
// A pointer that hasn't moved for this long was only parked there.
const parkedSeconds = 3;
// Where the creature is within the logo's square, as an ellipse.
const reach = { x: 0.514, y: 0.467, width: 0.31, height: 0.4 };

export async function createVoidCreature(
  canvas: HTMLCanvasElement,
  logo: TexImageSource,
) {
  const painter = await createPainter(canvas, {
    tear: tearShader,
    creature: creatureShader,
  });
  if (!painter) return null;
  const { gl, programs, noise } = painter;

  // Only the logo's shape is needed; both themes use the same one.
  const art = painter.createTexture(gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, logo);

  let tear = painter.createTarget(tearSide, gl.CLAMP_TO_EDGE);
  let nextTear = painter.createTarget(tearSide, gl.CLAMP_TO_EDGE);

  let layout: CreatureLayout = {
    width: 1,
    height: 1,
    x: 0,
    y: 0,
    size: 1,
    scale: 1,
  };
  let dark = false;
  let pointer: Point | null = null;
  let press: (Point & { left: number }) | null = null;
  let time = 0;
  let steps = 0;
  let speed = 0;
  let still = 0;
  let lastPointer: Point | null = null;
  let heat = 0;
  // How far the page is being torn right now, from 0 to 1.
  let strength = 0;
  let look: Point = { x: 0, y: 0 };
  let tearFrom: Point | null = null;

  const reaches = ({ x, y }: Point) =>
    Math.hypot(
      ((x - layout.x) / layout.size - reach.x) / reach.width,
      ((y - layout.y) / layout.size - reach.y) / reach.height,
    ) < 1;

  // The tear's own coordinates: in canvas heights, from the bottom left.
  const toTear = ({ x, y }: Point): Point => ({
    x: x / layout.height,
    y: 1 - y / layout.height,
  });

  const lingers = () => {
    const moved =
      pointer && lastPointer
        ? Math.hypot(pointer.x - lastPointer.x, pointer.y - lastPointer.y)
        : 0;
    lastPointer = pointer;
    still = moved > 0 ? 0 : still + stepSeconds;
    // Quick to notice a fast pointer, slower to believe it has settled.
    const now = moved / layout.size / stepSeconds;
    speed = approach(speed, now, now > speed ? 30 : 7, stepSeconds);

    return speed < lingerSpeed && still < parkedSeconds;
  };

  const moveTear = () => {
    const over = lingers() && pointer && reaches(pointer) ? pointer : null;
    const at = press ?? over;
    strength = approach(
      strength,
      at ? 1 : 0,
      press ? 14 : at ? 3.5 : 12,
      stepSeconds,
    );

    const pressed = press ? 1 - press.left / pressSeconds : 0;
    const to = at ? toTear(at) : tearFrom;
    programs.tear.use();
    programs.tear.setTexture("previous", 0, tear.texture);
    programs.tear.setTexture("noise", 1, noise);
    programs.tear.set("side", tearSide);
    programs.tear.set("aspect", layout.width / layout.height);
    programs.tear.set("time", time);
    programs.tear.set(
      "radius",
      ((0.24 + 0.16 * pressed) * layout.size) / layout.height,
    );
    programs.tear.set("strength", at ? strength : 0);
    programs.tear.set(
      "from",
      (tearFrom ?? to)?.x ?? 0,
      (tearFrom ?? to)?.y ?? 0,
    );
    programs.tear.set("to", to?.x ?? 0, to?.y ?? 0);
    painter.drawInto(nextTear.framebuffer, tearSide, tearSide);

    [tear, nextTear] = [nextTear, tear];
    tearFrom = at ? to : null;
    if (press) {
      press.left -= stepSeconds;
      if (press.left <= 0) press = null;
    }
  };

  const draw = () => {
    const { x, y, size, scale } = layout;

    programs.creature.use();
    programs.creature.setTexture("art", 0, art);
    programs.creature.setTexture("noise", 1, noise);
    programs.creature.setTexture("tear", 2, tear.texture);
    programs.creature.set("canvas", canvas.width, canvas.height);
    programs.creature.set("origin", x * scale, y * scale);
    programs.creature.set("size", size * scale);
    programs.creature.set("look", look.x, look.y);
    // The noise is far from its edge here, where every flame starts alike.
    programs.creature.set("time", time + 20);
    programs.creature.set("awake", Math.min(1, time / wakeSeconds) ** 2);
    programs.creature.set("heat", heat);
    programs.creature.set("ink", dark ? 1 : 0);
    painter.drawOnCanvas();
  };

  return {
    configure: (next: CreatureLayout) => {
      layout = next;
      painter.resize(next.width, next.height, next.scale);
      draw();
    },
    setDark: (next: boolean) => {
      dark = next;
      draw();
    },
    // Both in CSS pixels from the canvas's top left corner.
    point: (at: Point | null) => {
      pointer = at;
    },
    press: (at: Point) => {
      if (reaches(at)) press = { ...at, left: pressSeconds };
    },
    // Moves everything on by some seconds and draws it.
    advance: (dt: number) => {
      time += dt;

      let target: Point = {
        x: Math.sin(time * 0.4) * 0.35,
        y: Math.sin(time * 0.3) * 0.15,
      };
      let warmth = 0;
      if (pointer) {
        const dx = pointer.x - layout.x - layout.size * 0.512;
        const dy = pointer.y - layout.y - layout.size * 0.289;
        const distance = Math.hypot(dx, dy) + layout.size * 0.25;
        target = { x: dx / distance, y: dy / distance };
        warmth = reaches(pointer) ? 1 : 0;
      }
      const awake = Math.min(1, time / wakeSeconds);
      look = {
        x: approach(look.x, target.x * awake, 3, dt),
        y: approach(look.y, target.y * awake, 3, dt),
      };
      heat = approach(heat, warmth, 2.5, dt);

      steps = Math.min(maxSteps, steps + dt / stepSeconds);
      while (steps >= 1) {
        moveTear();
        steps -= 1;
      }
      draw();
    },
  };
}

export type VoidCreature = NonNullable<
  Awaited<ReturnType<typeof createVoidCreature>>
>;
