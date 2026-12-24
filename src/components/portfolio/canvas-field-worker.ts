// Draws the page's decorative canvases off the main thread. The page hands
// over each canvas and then only says how big it is, which theme is on, and
// whether to run; drawing here leaves the page free to respond to input.

import type { CanvasField, FieldKind, FieldMessage } from "./canvas-field";
import { engines } from "./canvas-field-engines";

const fields = new Map<FieldKind, CanvasField>();

addEventListener("message", (event: MessageEvent<FieldMessage>) => {
  const message = event.data;

  if (message.type === "canvas") {
    const created = engines[message.kind](message.canvas);
    if (created) fields.set(message.kind, created);
    return;
  }

  const field = fields.get(message.kind);
  if (message.type === "configure") {
    field?.configure(message.config);
  } else if (message.type === "run") {
    if (message.running) field?.start();
    else field?.stop();
  } else {
    field?.drawStill();
  }
});

// The page keeps its canvases unless this worker can really draw on them.
const canDraw =
  typeof requestAnimationFrame === "function" &&
  typeof OffscreenCanvas !== "undefined" &&
  new OffscreenCanvas(1, 1).getContext("2d") !== null;

postMessage({ ready: canDraw });
