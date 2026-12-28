// The stars behind the homepage. They used to be 200 elements, 64 of them
// with their own CSS animation, and the browser had to restyle all of those
// on every frame of a scroll. As one canvas they cost the page nothing.

import type { CanvasField, FieldCanvas, FieldContext } from "./canvas-field";

const columns = 20;
const rows = 10;
const count = columns * rows;
// Below this width, some of the stars are left out.
const wideMinWidth = 768;
// A twinkle takes many seconds, so ten drawings a second look smooth.
const frameMs = 100;

// The sky is the same on every visit.
const createSeededRandom = (seed: number) => {
  let state = seed;

  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

const createStars = () => {
  const random = createSeededRandom(7919);

  return Array.from({ length: count }, (_, index) => {
    // Spreads the twinkling stars and the wide-only ones evenly.
    const rank = (index * 73) % count;
    // In seconds.
    const duration = 13 + random() * 10;
    // The position is a share of the canvas; one star per cell of a grid.
    const x = ((index % columns) + 0.15 + random() * 0.7) / columns;
    const y = (Math.floor(index / columns) + 0.15 + random() * 0.7) / rows;
    // In CSS pixels.
    const size = 0.7 + random() * 1.2;
    const offset = random() * duration;
    // Unused, but every number drawn here decides where the next stars go.
    random();
    const base = 0.34 + random() * 0.28;
    random();
    const peak = 0.8 + random() * 0.18;

    return {
      x,
      y,
      size,
      duration,
      offset,
      base,
      peak,
      twinkles: rank < 64,
      wideOnly: rank >= 120,
    };
  });
};

const easeInOut = (value: number) => value * value * (3 - 2 * value);

// A star rests for the first 28% of its cycle, then brightens and fades.
const twinkle = (cycle: number) => {
  if (cycle < 0.28) return 0;
  return easeInOut(cycle < 0.64 ? (cycle - 0.28) / 0.36 : (1 - cycle) / 0.36);
};

export function createStarfield(canvas: FieldCanvas): CanvasField | null {
  const ctx = canvas.getContext("2d") as FieldContext | null;
  if (!ctx) return null;

  const stars = createStars();
  let config = { width: 0, height: 0, dpr: 0 };
  let timer: ReturnType<typeof setInterval> | undefined;

  const draw = (animated: boolean) => {
    const { width, dpr } = config;
    const now = performance.now() / 1000;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const star of stars) {
      if (star.wideOnly && width < wideMinWidth) continue;

      const { base, peak } = star;
      const glow =
        animated && star.twinkles
          ? twinkle(((now + star.offset) / star.duration) % 1)
          : 0;
      // On whole device pixels, so that dots this small stay crisp.
      const size = Math.max(1, Math.round(star.size * dpr));
      const x = Math.round(star.x * canvas.width);
      const y = Math.round(star.y * canvas.height);

      ctx.globalAlpha = base + (peak - base) * glow;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  return {
    configure: (next) => {
      const resized =
        next.width !== config.width ||
        next.height !== config.height ||
        next.dpr !== config.dpr;
      if (!resized) return;

      config = next;
      canvas.width = Math.floor(next.width * next.dpr);
      canvas.height = Math.floor(next.height * next.dpr);
      // Resizing clears the canvas.
      if (timer !== undefined) draw(true);
    },
    start: () => {
      if (timer !== undefined) return;
      draw(true);
      timer = setInterval(() => draw(true), frameMs);
    },
    stop: () => {
      clearInterval(timer);
      timer = undefined;
    },
    drawStill: () => draw(false),
  };
}
