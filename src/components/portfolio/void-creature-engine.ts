// Draws the hero's logo as a living creature: its outline burns, it leans
// towards the pointer, and where the pointer rests on it the page tears open
// onto the other theme (see void-creature.astro for when that happens).
//
// The first frame looks exactly like the still logo, so the canvas can take
// the picture's place unnoticed, and the flames then rise over a second.

import {
  creatureShader,
  noiseShader,
  tearShader,
  vertexShader,
} from "./void-creature-shaders";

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

const noiseSide = 512;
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

// Resolves once the graphics driver has built the program. That can take a
// while the first time, and asking for the result any earlier would make the
// whole page wait for it.
const isBuilt = async (gl: WebGLRenderingContext, program: WebGLProgram) => {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");

  while (
    parallel &&
    !gl.isContextLost() &&
    !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)
  ) {
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  return Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
};

const createProgram = async (gl: WebGLRenderingContext, fragment: string) => {
  const program = gl.createProgram();

  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexShader],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }

  gl.bindAttribLocation(program, 0, "corner");
  gl.linkProgram(program);
  if (!(await isBuilt(gl, program))) return null;

  const locations = new Map<string, WebGLUniformLocation | null>();
  const locate = (name: string) => {
    let location = locations.get(name);
    if (location === undefined) {
      location = gl.getUniformLocation(program, name);
      locations.set(name, location);
    }
    return location;
  };

  return {
    use: () => gl.useProgram(program),
    set: (name: string, x: number, y?: number) =>
      y === undefined
        ? gl.uniform1f(locate(name), x)
        : gl.uniform2f(locate(name), x, y),
    setTexture: (name: string, unit: number, texture: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(locate(name), unit);
    },
  };
};

const createTexture = (gl: WebGLRenderingContext, wrap: number) => {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return texture;
};

// A square texture that can be drawn into.
const createTarget = (
  gl: WebGLRenderingContext,
  side: number,
  wrap: number,
) => {
  const texture = createTexture(gl, wrap);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    side,
    side,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  );
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    texture,
    0,
  );
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { texture, framebuffer };
};

const approach = (value: number, target: number, rate: number, dt: number) =>
  value + (target - value) * (1 - Math.exp(-rate * dt));

export async function createVoidCreature(
  canvas: HTMLCanvasElement,
  logo: TexImageSource,
) {
  // Without a real graphics chip the still logo is the better choice.
  const gl = canvas.getContext("webgl", {
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;

  const [noiseProgram, tearProgram, creatureProgram] = await Promise.all(
    [noiseShader, tearShader, creatureShader].map((shader) =>
      createProgram(gl, shader),
    ),
  );
  if (!noiseProgram || !tearProgram || !creatureProgram) return null;

  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const drawInto = (
    framebuffer: WebGLFramebuffer | null,
    width: number,
    height: number,
  ) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // Only the logo's shape is needed; both themes use the same one.
  const art = createTexture(gl, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, logo);

  const noise = createTarget(gl, noiseSide, gl.REPEAT);
  noiseProgram.use();
  noiseProgram.set("side", noiseSide);
  drawInto(noise.framebuffer, noiseSide, noiseSide);

  let tear = createTarget(gl, tearSide, gl.CLAMP_TO_EDGE);
  let nextTear = createTarget(gl, tearSide, gl.CLAMP_TO_EDGE);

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
    tearProgram.use();
    tearProgram.setTexture("previous", 0, tear.texture);
    tearProgram.setTexture("noise", 1, noise.texture);
    tearProgram.set("side", tearSide);
    tearProgram.set("aspect", layout.width / layout.height);
    tearProgram.set("time", time);
    tearProgram.set(
      "radius",
      ((0.24 + 0.16 * pressed) * layout.size) / layout.height,
    );
    tearProgram.set("strength", at ? strength : 0);
    tearProgram.set("from", (tearFrom ?? to)?.x ?? 0, (tearFrom ?? to)?.y ?? 0);
    tearProgram.set("to", to?.x ?? 0, to?.y ?? 0);
    drawInto(nextTear.framebuffer, tearSide, tearSide);

    [tear, nextTear] = [nextTear, tear];
    tearFrom = at ? to : null;
    if (press) {
      press.left -= stepSeconds;
      if (press.left <= 0) press = null;
    }
  };

  const draw = () => {
    const { x, y, size, scale } = layout;

    creatureProgram.use();
    creatureProgram.setTexture("art", 0, art);
    creatureProgram.setTexture("noise", 1, noise.texture);
    creatureProgram.setTexture("tear", 2, tear.texture);
    creatureProgram.set("canvas", canvas.width, canvas.height);
    creatureProgram.set("origin", x * scale, y * scale);
    creatureProgram.set("size", size * scale);
    creatureProgram.set("look", look.x, look.y);
    // The noise is far from its edge here, where every flame starts alike.
    creatureProgram.set("time", time + 20);
    creatureProgram.set("awake", Math.min(1, time / wakeSeconds) ** 2);
    creatureProgram.set("heat", heat);
    creatureProgram.set("ink", dark ? 1 : 0);
    drawInto(null, canvas.width, canvas.height);
  };

  return {
    configure: (next: CreatureLayout) => {
      layout = next;
      const width = Math.max(1, Math.round(next.width * next.scale));
      const height = Math.max(1, Math.round(next.height * next.scale));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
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
