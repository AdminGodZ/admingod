// Where a project's logo goes in project-showcase.astro, by how many projects
// it is away from the one in the middle. The page is built with these places
// already filled in, and the browser works them out again while it moves.

// The projects form a ring, so the last one is also just before the first.
export const distanceFrom = (index: number, position: number, count: number) =>
  ((((index - position + count / 2) % count) + count) % count) - count / 2;

export const placeProject = (distance: number) => {
  const away = Math.abs(distance);
  // The second neighbour sits closer to the first than that to the middle.
  const steps = Math.sign(distance) * (away < 1 ? away : 1 + (away - 1) * 0.66);
  const scale = 1 / (1 + away * 0.62);

  return {
    transform: `translate(calc(var(--gap) * ${steps.toFixed(4)}), ${(away * -7).toFixed(2)}px) scale(${scale.toFixed(4)})`,
    opacity: Math.max(0, 1 - away * 0.43).toFixed(3),
    order: String(10 - Math.round(away)),
  };
};
