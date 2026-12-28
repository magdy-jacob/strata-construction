export const scrollStore = {
  target: 0,
  value: 0,
};

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// a podium is already standing when the page loads; the rest climbs with scroll
export const buildFromProgress = (p: number) => 0.12 + smoothstep(0.04, 0.52, p) * 0.88;
