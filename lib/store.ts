export const scrollStore = {
  target: 0,
  value: 0,
};

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// a podium is already standing when the page loads; the rest climbs with scroll
// up to the walk track, where the tower is finished and the tour begins
export const buildFromProgress = (p: number) => 0.12 + smoothstep(0.04, 0.52, p) * 0.88;

/* ------------------------------- the walk -------------------------------- */

export const FLOORS = 20;
export const FLOOR_H = 3.2;
// the level the walk is authored on, and the one used before anyone chooses
export const PORTAL_FLOOR = 8;

// The camera's own progress scale, shared with the path in lib/world.ts. The
// page does not drive it directly any more: the walk has a track of its own
// (see components/ScrollDirector.tsx), so a level takes as long to walk as the
// track is long, whatever the rest of the site measures.
export const CAM_EXTERIOR = 0.1; // the tower from outside
export const CAM_APPROACH = 0.16; // the climb to the level, the door
export const CAM_WALK_END = 0.86; // the last stop; everything after is the way out

export type WalkPhase = "outside" | "choose" | "inside" | "exit";

export const walkStore = {
  floor: PORTAL_FLOOR,
  phase: "outside" as WalkPhase,
};

// 0 at the top of the walk track, 1 at its end, and whether the visitor is in it
export const trackStore = { target: 0, value: 0, live: false };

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
export const updateWalk = (camP: number, inTrack: boolean) => {
  let phase: WalkPhase = "outside";
  if (inTrack) {
    if (camP < CAM_APPROACH) phase = "choose";
    else if (camP < CAM_WALK_END) phase = "inside";
    else phase = "exit";
  }
  if (phase !== walkStore.phase) {
    walkStore.phase = phase;
    emit();
  }
};
