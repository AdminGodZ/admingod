// Keeps the canvases of the void moving, but never at the page's expense:
// they stop while they are off screen or the tab is hidden, and a graphics
// chip that can't keep up gets fewer pixels to draw, or none.

// Below this share of the canvas on screen, it stops moving.
const minVisibleRatio = 0.1;
// Everything drawn is soft, so it doesn't need every pixel of a sharp screen.
const maxScale = 1.5;
// Screens faster than 60 Hz skip frames; smoke looks no better there.
const minFrameMs = 1000 / 75;
// If frames take longer than this on average, it is drawn at fewer pixels,
// and if that doesn't help either, it gives up.
const slowFrameMs = 42;
const framesPerCheck = 45;
const minQuality = 0.5;

type Drawing = {
  // Moves everything on by some seconds and draws it.
  advance: (seconds: number) => void;
  // The number of canvas pixels per CSS pixel has changed.
  resize: () => void;
  // It is too slow here, or the graphics are gone.
  giveUp: () => void;
};

export const createLoop = (canvas: HTMLCanvasElement, drawing: Drawing) => {
  const listeners = new AbortController();
  const { signal } = listeners;
  let quality = 1;
  let onScreen = false;
  let frame = 0;
  let last = 0;
  let frames = 0;
  let spent = 0;

  const keepUp = (elapsed: number) => {
    frames += 1;
    spent += elapsed;
    if (frames < framesPerCheck) return true;

    const slow = spent / frames > slowFrameMs;
    frames = spent = 0;
    if (!slow) return true;

    quality *= 0.7;
    if (quality < minQuality) return false;
    drawing.resize();
    return true;
  };

  const tick = (now: number) => {
    const elapsed = now - last;
    if (elapsed >= minFrameMs) {
      last = now;
      drawing.advance(Math.min(elapsed / 1000, 0.05));
      // A long gap is the page being busy, not the drawing being slow.
      if (elapsed < 250 && !keepUp(elapsed)) {
        stop();
        return;
      }
    }
    frame = requestAnimationFrame(tick);
  };

  const run = () => {
    cancelAnimationFrame(frame);
    if (!onScreen || document.hidden) return;
    last = performance.now();
    frames = spent = 0;
    frame = requestAnimationFrame(tick);
  };

  const visibility = new IntersectionObserver(
    ([entry]) => {
      onScreen = (entry?.intersectionRatio ?? 0) > minVisibleRatio;
      run();
    },
    { threshold: [0, minVisibleRatio, minVisibleRatio * 2] },
  );

  const stop = () => {
    cancelAnimationFrame(frame);
    listeners.abort();
    visibility.disconnect();
    drawing.giveUp();
  };

  return {
    // For the listeners of the drawing, which end when it gives up.
    signal,
    // How many canvas pixels to draw per CSS pixel.
    scale: () => Math.min(window.devicePixelRatio || 1, maxScale) * quality,
    // Without motion it only draws again when something about it changes.
    start: (moving = true) => {
      canvas.addEventListener("webglcontextlost", stop, { signal });
      if (!moving) return;
      document.addEventListener("visibilitychange", run, { signal });
      visibility.observe(canvas);
    },
  };
};

// Tells right away, and again whenever it changes, whether the theme is dark.
export const watchTheme = (
  onTheme: (dark: boolean) => void,
  signal: AbortSignal,
) => {
  const root = document.documentElement;
  const read = () => onTheme(root.classList.contains("dark"));
  const theme = new MutationObserver(read);

  theme.observe(root, { attributes: true, attributeFilter: ["class"] });
  signal.addEventListener("abort", () => theme.disconnect());
  read();
};

// Resolves when the element is less than a screen away.
export const comesNear = (element: Element) =>
  new Promise<void>((resolve) => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        resolve();
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(element);
  });
