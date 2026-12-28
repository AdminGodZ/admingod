// The contact page's rising particles. This file only knows about a canvas to draw
// on, so the same code runs in a worker (canvas-field-worker.ts) or, where
// that isn't possible, on the page itself (canvas-field.astro).

import type {
  CanvasField,
  FadeStop,
  FieldCanvas,
  FieldConfig,
  FieldContext,
} from "./canvas-field";

type Particle = {
  x: number;
  y: number;
  speed: number;
  size: number;
  alpha: number;
  drift: number;
  phase: number;
  sprite: number;
};

// A pre-drawn glowing dot, with how far its glow reaches past the dot.
type Sprite = {
  image: FieldCanvas;
  offset: number;
  extent: number;
};

// Particle sizes run from 1px to 3.4px; each 0.4px step gets its own sprite.
const minSize = 1;
const sizeRange = 2.4;
const spriteStep = 0.4;
const spriteCount = Math.round(sizeRange / spriteStep) + 1;
// On 120Hz screens every other frame is skipped: the particles drift slowly
// enough that drawing them 120 times a second only costs battery.
const minFrameMs = 10;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const createCanvas = (size: number) => {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(size, size);
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
};

// The opacity for every row of the canvas, read off the fade's stops.
const createFadeRows = (stops: FadeStop[], height: number) =>
  Float32Array.from({ length: height + 1 }, (_, row) => {
    const at = row / height;
    const next = stops.findIndex(([position]) => position >= at);
    if (next === -1) return stops.at(-1)?.[1] ?? 1;

    const [end, endOpacity] = stops[next];
    if (next === 0) return endOpacity;
    const [start, startOpacity] = stops[next - 1];
    const share = (at - start) / (end - start);
    return startOpacity + (endOpacity - startOpacity) * share;
  });

function sampleEdgeX(width: number) {
  if (Math.random() < 0.14) {
    const centerSpread = width * 0.14;
    return width * 0.5 + (Math.random() - 0.5) * centerSpread;
  }

  const side = Math.random() < 0.5 ? -1 : 1;
  const edgeBias = Math.random() ** 0.36;
  const center = width * 0.5;
  const offset = edgeBias * width * 0.48;
  return center + side * offset;
}

function resetParticle(particle: Particle, width: number, height: number) {
  particle.x = sampleEdgeX(width);
  particle.y = height + Math.random() * (height * 0.25 + 20);
  particle.speed = 0.42 + Math.random() * 1.25;
  particle.size = minSize + Math.random() * sizeRange;
  particle.sprite = Math.round((particle.size - minSize) / spriteStep);
  particle.alpha = 0.22 + Math.random() * 0.62;
  particle.drift = (Math.random() - 0.5) * 0.18;
  particle.phase = Math.random() * Math.PI * 2;
}

export function createParticleField(canvas: FieldCanvas): CanvasField | null {
  const ctx = canvas.getContext("2d") as FieldContext | null;
  if (!ctx) return null;

  let width = 0;
  let height = 0;
  let dpr = 0;
  let dark = false;
  let fadeRows = new Float32Array();
  let particles: Particle[] = [];
  let sprites: Sprite[] = [];
  let raf = 0;
  let last = performance.now();

  // Canvas shadows are slow, far too slow to draw on hundreds of particles
  // every frame on a phone. Each size of dot is drawn with its glow once,
  // and the frames stamp those copies instead.
  const createSprites = () =>
    Array.from({ length: spriteCount }, (_, index): Sprite => {
      const size = minSize + index * spriteStep;
      // Shadow blur is in device pixels; the canvas transform doesn't scale it.
      const blur = 6 + size * 2.6;
      const padding = Math.ceil(blur * 1.5);
      const core = size * dpr;
      const extent = Math.ceil(core + padding * 2);
      const image = createCanvas(extent);
      const spriteCtx = image.getContext("2d") as FieldContext | null;
      if (spriteCtx) {
        spriteCtx.fillStyle = dark ? "rgb(226, 226, 226)" : "rgb(22, 22, 22)";
        spriteCtx.shadowBlur = blur;
        spriteCtx.shadowColor = dark
          ? "rgba(255, 255, 255, 0.18)"
          : "rgba(0, 0, 0, 0.35)";
        spriteCtx.fillRect(padding, padding, core, core);
      }
      return { image, offset: padding / dpr, extent: extent / dpr };
    });

  const configure = (config: FieldConfig) => {
    // Mobile browsers report a resize while the URL bar slides in and out;
    // keep the running field unless the canvas really changed size.
    const resized =
      config.width !== width || config.height !== height || config.dpr !== dpr;
    if (!resized && config.dark === dark) return;

    width = config.width;
    height = config.height;
    dpr = config.dpr;
    dark = config.dark;
    sprites = createSprites();
    if (!resized) return;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    fadeRows = createFadeRows(config.fade, height);

    const count = clamp(Math.floor(width / 4.8), 220, 560);
    particles = Array.from({ length: count }, () => {
      const particle = {} as Particle;
      resetParticle(particle, width, height);
      particle.y -= Math.random() * height * 0.24;
      return particle;
    });
  };

  const draw = (now: number) => {
    const delta = Math.min(40, now - last);
    last = now;
    const dt = delta / 16.666;
    const time = now * 0.001;

    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < particles.length; i += 1) {
      const particle = particles[i];
      particle.y -= particle.speed * dt;
      particle.x +=
        Math.sin(time * 0.8 + particle.phase) * 0.08 + particle.drift * dt;

      const centerPull = (width * 0.5 - particle.x) * 0.0008;
      particle.x += centerPull;

      if (particle.y < -8 || particle.x < -12 || particle.x > width + 12) {
        resetParticle(particle, width, height);
      }

      const rise = 1 - clamp(particle.y / height, 0, 1);
      const fade = clamp(1 - rise * 0.95, 0.06, 1);
      const row = clamp(Math.round(particle.y), 0, height);
      const alpha = clamp(particle.alpha * fade * 1.08, 0, 1) * fadeRows[row];
      const sprite = sprites[particle.sprite];
      if (!sprite) continue;
      ctx.globalAlpha = dark ? alpha * 0.72 : alpha;
      ctx.drawImage(
        sprite.image,
        particle.x - sprite.offset,
        particle.y - sprite.offset,
        sprite.extent,
        sprite.extent,
      );
    }

    ctx.globalAlpha = 1;
  };

  const frame = (now: number) => {
    if (now - last >= minFrameMs) draw(now);
    raf = requestAnimationFrame(frame);
  };

  return {
    configure,
    start: () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop: () => {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    // Draws the field as it stands, without moving the particles on.
    drawStill: () => draw(last),
  };
}
