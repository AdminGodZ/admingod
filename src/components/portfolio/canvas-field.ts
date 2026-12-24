// What the page, the worker and the drawing code agree on for a decorative
// canvas (see canvas-field.astro).

export type FieldKind = "particles" | "stars";

export type FadeStop = [position: number, opacity: number];

export type FieldConfig = {
  // Canvas size in CSS pixels, and the pixel ratio to draw it at.
  width: number;
  height: number;
  dpr: number;
  dark: boolean;
  // How strongly to draw from the top of the canvas (0) to the bottom (1),
  // as pairs of position and opacity.
  fade: FadeStop[];
};

export type CanvasField = {
  configure: (config: FieldConfig) => void;
  start: () => void;
  stop: () => void;
  // Draws the field once as it stands, without moving it on.
  drawStill: () => void;
};

export type FieldCanvas = HTMLCanvasElement | OffscreenCanvas;

export type FieldContext =
  CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type FieldMessage = { kind: FieldKind } & (
  | { type: "canvas"; canvas: OffscreenCanvas }
  | { type: "configure"; config: FieldConfig }
  | { type: "run"; running: boolean }
  | { type: "still" }
);
