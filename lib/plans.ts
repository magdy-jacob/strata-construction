// Floor plans. Pure data: no three.js here. One plan per level, so no two
// levels share an arrangement. The walkthrough camera is derived from the plan
// rather than authored by hand.

export type Side = "front" | "back" | "left" | "right";

export type RoomKind = "living" | "bedroom" | "kitchen" | "bath" | "dining" | "study";

export type Rect = { x0: number; z0: number; x1: number; z1: number };

export type Room = {
  kind: RoomKind;
  rect: Rect;
  // which side of the room the doorway sits on
  door: Side;
  // which side the furniture backs onto (usually opposite the door)
  face: Side;
};

export type Point = [number, number];

export type Stop = {
  pos: Point;
  look: Point;
  // what the visitor is looking at, for the plan check and for debugging
  of: string;
};

export type Style = "spine" | "cross" | "corridor" | "open";

export type Plan = {
  id: number;
  style: Style;
  hall: Rect;
  rooms: Room[];
  entry: Side;
  exit: Side;
  stops: Stop[];
};

export const PLATE = 12.6;
const EDGE = PLATE / 2;
const HALL_HALF = 1.7;

const cx = (r: Rect) => (r.x0 + r.x1) / 2;
const cz = (r: Rect) => (r.z0 + r.z1) / 2;
const w = (r: Rect) => r.x1 - r.x0;
const d = (r: Rect) => r.z1 - r.z0;

const opposite = (s: Side): Side =>
  s === "front" ? "back" : s === "back" ? "front" : s === "left" ? "right" : "left";

// a point just inside a rect on the given side, pushed in by `inset`
const inside = (r: Rect, side: Side, inset: number): Point => {
  switch (side) {
    case "front":
      return [cx(r), r.z1 - inset];
    case "back":
      return [cx(r), r.z0 + inset];
    case "left":
      return [r.x0 + inset, cz(r)];
    case "right":
      return [r.x1 - inset, cz(r)];
  }
};

const centre = (r: Rect): Point => [cx(r), cz(r)];

// a point outside a rect on the given side, used for looking out of the building
const outside = (r: Rect, side: Side, dist: number): Point => {
  switch (side) {
    case "front":
      return [cx(r), r.z1 + dist];
    case "back":
      return [cx(r), r.z0 - dist];
    case "left":
      return [r.x0 - dist, cz(r)];
    case "right":
      return [r.x1 + dist, cz(r)];
  }
};

// the doorway between a room and the hall, walked towards from the hall side
const doorPoint = (room: Room, hall: Rect, inset: number): Point => {
  const r = room.rect;
  switch (room.door) {
    case "front":
      return [Math.max(r.x0 + 0.9, Math.min(r.x1 - 0.9, cx(hall))), r.z1 - inset];
    case "back":
      return [Math.max(r.x0 + 0.9, Math.min(r.x1 - 0.9, cx(hall))), r.z0 + inset];
    case "left":
      return [r.x0 + inset, Math.max(r.z0 + 0.9, Math.min(r.z1 - 0.9, cz(hall)))];
    case "right":
      return [r.x1 - inset, Math.max(r.z0 + 0.9, Math.min(r.z1 - 0.9, cz(hall)))];
  }
};

/* ------------------------------- styles ---------------------------------- */

// hall down the middle, rooms either side. the split point between the two
// rooms on each side moves from floor to floor.
function spine(id: number, splitL: number, splitR: number, kinds: RoomKind[]): Plan {
  const hall: Rect = { x0: -HALL_HALF, z0: -EDGE, x1: HALL_HALF, z1: EDGE };
  const rooms: Room[] = [
    {
      kind: kinds[0],
      rect: { x0: -EDGE, z0: splitL, x1: -HALL_HALF, z1: EDGE },
      door: "right",
      face: "left",
    },
    {
      kind: kinds[1],
      rect: { x0: -EDGE, z0: -EDGE, x1: -HALL_HALF, z1: splitL },
      door: "right",
      face: "left",
    },
    {
      kind: kinds[2],
      rect: { x0: HALL_HALF, z0: splitR, x1: EDGE, z1: EDGE },
      door: "left",
      face: "right",
    },
    {
      kind: kinds[3],
      rect: { x0: HALL_HALF, z0: -EDGE, x1: EDGE, z1: splitR },
      door: "left",
      face: "right",
    },
  ];
  return { id, style: "spine", hall, rooms, entry: "front", exit: "back", stops: [] };
}

// hall across the middle, rooms front and back, entered from the side
function cross(id: number, entry: Side, kinds: RoomKind[]): Plan {
  const hall: Rect = { x0: -EDGE, z0: -HALL_HALF, x1: EDGE, z1: HALL_HALF };
  const rooms: Room[] = [
    { kind: kinds[0], rect: { x0: -EDGE, z0: HALL_HALF, x1: -0.4, z1: EDGE }, door: "back", face: "front" },
    { kind: kinds[1], rect: { x0: -0.4, z0: HALL_HALF, x1: EDGE, z1: EDGE }, door: "back", face: "front" },
    { kind: kinds[2], rect: { x0: -EDGE, z0: -EDGE, x1: -0.4, z1: -HALL_HALF }, door: "front", face: "back" },
    { kind: kinds[3], rect: { x0: -0.4, z0: -EDGE, x1: EDGE, z1: -HALL_HALF }, door: "front", face: "back" },
  ];
  return { id, style: "cross", hall, rooms, entry, exit: opposite(entry), stops: [] };
}

// corridor down one edge, rooms stacked beside it
function corridor(id: number, side: Side, cuts: number[], kinds: RoomKind[]): Plan {
  const hall: Rect =
    side === "left"
      ? { x0: -EDGE, z0: -EDGE, x1: -EDGE + 2.8, z1: EDGE }
      : { x0: EDGE - 2.8, z0: -EDGE, x1: EDGE, z1: EDGE };
  const rx0 = side === "left" ? hall.x1 : -EDGE;
  const rx1 = side === "left" ? EDGE : hall.x0;
  const door: Side = side === "left" ? "left" : "right";
  const face: Side = side === "left" ? "right" : "left";
  const rooms: Room[] = [];
  let z0 = -EDGE;
  cuts.forEach((z1, i) => {
    rooms.push({ kind: kinds[i], rect: { x0: rx0, z0, x1: rx1, z1 }, door, face });
    z0 = z1;
  });
  return { id, style: "corridor", hall, rooms, entry: "front", exit: "back", stops: [] };
}

// no hall: one open living space at the front, the rest walled off, and the
// way out is through a side wall rather than the back
function open(id: number, entry: Side, kinds: RoomKind[]): Plan {
  const hall: Rect = { x0: -EDGE, z0: -1.0, x1: EDGE, z1: EDGE };
  const exit: Side = entry === "left" ? "right" : "left";
  const rooms: Room[] = [
    { kind: kinds[0], rect: { x0: -EDGE, z0: -EDGE, x1: -0.2, z1: -1.0 }, door: "front", face: "back" },
    { kind: kinds[1], rect: { x0: -0.2, z0: -EDGE, x1: EDGE, z1: -1.0 }, door: "front", face: "back" },
  ];
  return { id, style: "open", hall, rooms, entry, exit, stops: [] };
}

/* ------------------------------- stops ----------------------------------- */

const ENTRY_INSET = 1.2;

// Walk the plan: in through the entry, down the hall, into each room in the
// order they are passed, then out through the exit.
function stopsFor(plan: Plan): Stop[] {
  const stops: Stop[] = [];
  const hall = plan.hall;
  const hallEntry = inside(hall, plan.entry, ENTRY_INSET);
  const hallExit = inside(hall, plan.exit, ENTRY_INSET);

  stops.push({
    pos: hallEntry,
    look: centre(hall),
    of: "entry",
  });

  // rooms in the order the hall passes them
  const along = plan.entry === "front" || plan.entry === "back" ? "z" : "x";
  const sign = plan.entry === "front" || plan.entry === "right" ? -1 : 1;
  const ordered = [...plan.rooms].sort((a, b) => {
    const av = along === "z" ? cz(a.rect) : cx(a.rect);
    const bv = along === "z" ? cz(b.rect) : cx(b.rect);
    return (av - bv) * sign;
  });

  for (const room of ordered) {
    const dp = doorPoint(room, hall, 0.55);
    const c = centre(room.rect);
    // from the hall, look into the room
    stops.push({ pos: dp, look: c, of: `${room.kind}:door` });
    // step inside and look at the room's far end
    const inRoom = inside(room.rect, room.door, 0.9);
    stops.push({ pos: inRoom, look: c, of: `${room.kind}:inside` });
    // back out to the hall
    stops.push({ pos: doorPoint(room, hall, 0.7), look: c, of: `${room.kind}:out` });
  }

  stops.push({ pos: hallExit, look: outside(hall, plan.exit, 30), of: "exit" });
  return stops;
}

/* ------------------------------ the set ---------------------------------- */

type Spec = { make: () => Plan };

const SPECS: Spec[] = [
  // 1 spine, living left front
  { make: () => spine(0, -1.2, 0.4, ["living", "bedroom", "kitchen", "dining"]) },
  // 2 cross, entered from the right
  { make: () => cross(1, "right", ["living", "kitchen", "bedroom", "bath"]) },
  // 3 corridor down the left, three rooms
  { make: () => corridor(2, "left", [-1.6, 3.0], ["living", "kitchen", "bedroom"]) },
  // 4 open plan at the front
  { make: () => open(3, "front", ["bedroom", "kitchen", "bath"]) },
  // 5 spine, splits the other way round
  { make: () => spine(4, 2.4, -2.2, ["kitchen", "living", "bedroom", "study"]) },
  // 6 cross, entered from the left
  { make: () => cross(5, "left", ["bedroom", "living", "bath", "kitchen"]) },
  // 7 corridor down the right
  { make: () => corridor(6, "right", [-2.4, 2.2], ["kitchen", "bedroom", "living"]) },
  // 8 spine with the kitchen on the left
  { make: () => spine(7, 0.8, -0.8, ["kitchen", "dining", "living", "bedroom"]) },
  // 9 cross, entered from the right, bathroom front
  { make: () => cross(8, "right", ["bath", "living", "kitchen", "bedroom"]) },
  // 10 corridor left, four rooms
  { make: () => corridor(9, "left", [-3.4, 0.4, 3.6], ["living", "dining", "kitchen", "bedroom"]) },
  // 11 open plan, entered from the left
  { make: () => open(10, "left", ["kitchen", "bedroom", "bath"]) },
  // 12 spine, bedroom first on the left
  { make: () => spine(11, 1.6, 2.8, ["bedroom", "living", "study", "kitchen"]) },
  // 13 cross, entered from the left
  { make: () => cross(12, "left", ["kitchen", "dining", "living", "bedroom"]) },
  // 14 corridor right, three rooms, bedroom front
  { make: () => corridor(13, "right", [-0.6, 3.4], ["bedroom", "living", "kitchen"]) },
  // 15 spine, study and bath
  { make: () => spine(14, -2.6, 1.2, ["living", "bedroom", "kitchen", "bath"]) },
  // 16 cross, entered from the right
  { make: () => cross(15, "right", ["living", "bedroom", "dining", "kitchen"]) },
  // 17 corridor left, kitchen at the front
  { make: () => corridor(16, "left", [-0.2, 3.8], ["kitchen", "living", "bedroom"]) },
  // 18 open plan, entered from the right
  { make: () => open(17, "right", ["bedroom", "bath", "kitchen"]) },
  // 19 spine, living on the right this time
  { make: () => spine(18, -0.4, 3.0, ["kitchen", "bedroom", "living", "dining"]) },
  // 20 corridor right, four rooms
  { make: () => corridor(19, "right", [-3.8, 0.2, 3.6], ["living", "bedroom", "kitchen", "bath"]) },
];

export const planFor = (index: number): Plan => {
  const plan = SPECS[index % SPECS.length].make();
  plan.id = index;
  plan.stops = stopsFor(plan);
  return plan;
};

export const PLAN_COUNT = SPECS.length;
