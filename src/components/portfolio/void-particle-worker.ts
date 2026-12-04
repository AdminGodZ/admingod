// Runs the hero's particles off the main thread. The page hands over the
// canvas and then only says how big it is, which theme is on, and whether to
// run; drawing every frame here leaves the page free to respond to input.

import {
  createParticleField,
  type FieldConfig,
  type ParticleField,
} from "./void-particle-engine";

export type FieldMessage =
  | { type: "canvas"; canvas: OffscreenCanvas }
  | { type: "configure"; config: FieldConfig }
  | { type: "run"; running: boolean }
  | { type: "still" };

let field: ParticleField | null = null;

addEventListener("message", (event: MessageEvent<FieldMessage>) => {
  const message = event.data;

  if (message.type === "canvas") {
    field = createParticleField(message.canvas);
  } else if (message.type === "configure") {
    field?.configure(message.config);
  } else if (message.type === "run") {
    if (message.running) field?.start();
    else field?.stop();
  } else {
    field?.drawStill();
  }
});

// The page keeps the canvas unless this worker can really draw on it.
const canDraw =
  typeof requestAnimationFrame === "function" &&
  typeof OffscreenCanvas !== "undefined" &&
  new OffscreenCanvas(1, 1).getContext("2d") !== null;

postMessage({ ready: canDraw });
