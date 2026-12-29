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

/* ------------------------------- the walk -------------------------------- */

export const FLOORS = 20;
export const FLOOR_H = 3.2;
// the level the walk is authored on, and the one used before anyone chooses
export const PORTAL_FLOOR = 8;

// scroll positions the walk and the level chooser live between
export const CHOOSE_FROM = 0.55;
export const ENTER_AT = 0.655;
export const LEAVE_AT = 0.975;
export const RESET_BELOW = 0.52;

export type WalkPhase = "outside" | "choose" | "inside";

export const walkStore = {
  floor: PORTAL_FLOOR,
  phase: "outside" as WalkPhase,
};

type Listener = () => void;
const listeners = new Set<Listener>();

export const subscribeWalk = (fn: Listener) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

const emit = () => {
  listeners.forEach((fn) => fn());
};

export const setWalkFloor = (index: number) => {
  const next = Math.max(0, Math.min(FLOORS - 1, Math.round(index)));
  if (next === walkStore.floor) return;
  walkStore.floor = next;
  emit();
};

// called every frame; only notifies the panel when the phase actually changes
export const updateWalk = (p: number) => {
  let phase: WalkPhase = "outside";
  if (p >= CHOOSE_FROM && p < ENTER_AT) phase = "choose";
  else if (p >= ENTER_AT && p < LEAVE_AT) phase = "inside";
  if (phase !== walkStore.phase) {
    walkStore.phase = phase;
    emit();
  }
};
