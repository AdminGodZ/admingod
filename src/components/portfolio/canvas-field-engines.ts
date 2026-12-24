import type { CanvasField, FieldCanvas, FieldKind } from "./canvas-field";
import { createStarfield } from "./starfield-engine";
import { createParticleField } from "./void-particle-engine";

export const engines: Record<
  FieldKind,
  (canvas: FieldCanvas) => CanvasField | null
> = {
  particles: createParticleField,
  stars: createStarfield,
};
