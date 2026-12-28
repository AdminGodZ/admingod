// Where the tools are on their way around the black hole. The page is built
// with the starting places filled in, and the browser moves on from there.

// The ring and the orbits are circles seen from the side, leaning over by
// this angle. How flat they look is up to the styles in black-hole.astro.
export const tilt = -0.17;

export type Orbits = {
  // How many radii of the hole the outer orbit measures.
  reach: number;
  // The size of the inner orbit, as a share of the outer one. At 1 all tools
  // are on the same orbit.
  inner: number;
  // How flat they look, from 0 to 1.
  flatness: number;
};

// Radians the tools move in a second.
const innerSpeed = 0.126;
const outerSpeed = 0.088;
// With these, none of them starts out behind the hole.
const innerStart = 0.85;
const outerStart = 1.1;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const placeTool = (
  index: number,
  count: number,
  seconds: number,
  { reach, inner, flatness }: Orbits,
) => {
  // Every other tool is on the inner orbit.
  const isInner = index % 2 === 0;
  const angle =
    (index / count) * Math.PI * 2 +
    (isInner && inner < 1
      ? innerStart + seconds * innerSpeed
      : outerStart + seconds * outerSpeed);
  const x = Math.cos(angle);
  // From -1 behind the hole to 1 in front of it.
  const depth = Math.sin(angle);
  // The distance from the middle of the hole, in radii of it.
  const away = Math.hypot(x, depth * flatness) * reach * (isInner ? inner : 1);
  const orbit = isInner ? "var(--reach) * var(--inner-orbit)" : "var(--reach)";

  return {
    transform: [
      `rotate(${tilt}rad)`,
      `translate(calc(${orbit} * ${x.toFixed(4)}), calc(${orbit} * var(--flatness) * ${depth.toFixed(4)}))`,
      `rotate(${-tilt}rad)`,
      `scale(${(0.9 + 0.22 * depth).toFixed(3)})`,
    ].join(" "),
    opacity: (
      (0.62 + 0.38 * smooth(-0.6, 0.4, depth)) *
      (depth < 0 ? smooth(1, 1.45, away) : 1)
    ).toFixed(3),
    order: depth > 0 ? "3" : "1",
    inFront: depth > 0 && away < 1,
  };
};
