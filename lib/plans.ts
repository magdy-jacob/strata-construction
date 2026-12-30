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
  // how far below eye level the camera aims at this stop. small rooms with low
  // fixtures (a bath, a dining table) need a steeper aim or the frame fills
  // with the wall above them.
  aim?: number;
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

const onEdge = (v: number) => Math.abs(Math.abs(v) - PLATE / 2) < 0.001;

const lineOf = (r: Rect, s: Side) =>
  s === "front" ? r.z1 : s === "back" ? r.z0 : s === "left" ? r.x0 : r.x1;

const spanOf = (r: Rect, s: Side) => (s === "front" || s === "back" ? r.x1 - r.x0 : r.z1 - r.z0);

// The wall a room's furniture backs onto: an interior wall that is not the
// doorway, preferring the longest. Glass never counts.
export const faceSide = (room: Room): Side => {
  const sides: Side[] = ["front", "back", "left", "right"];
  const candidates = sides
    .filter((s) => !onEdge(lineOf(room.rect, s)) && s !== room.door)
    .sort((a, b) => spanOf(room.rect, b) - spanOf(room.rect, a));
  return candidates[0] ?? opposite(room.door);
};

// a point just inside a room's doorway wall, offset along that wall, so the
// camera stands at the edge of the room and looks across it rather than
// standing in the furniture
const corner = (r: Rect, door: Side, t: number, inset = 0.95): Point => {
  const along = door === "front" || door === "back" ? [r.x0, r.x1] : [r.z0, r.z1];
  const v = along[0] + (along[1] - along[0]) * t;
  switch (door) {
    case "front":
      return [v, r.z1 - inset];
    case "back":
      return [v, r.z0 + inset];
    case "left":
      return [r.x0 + inset, v];
    case "right":
      return [r.x1 - inset, v];
  }
};

// the corner of a room where the furniture wall meets one end of it
const farCorner = (r: Rect, face: Side, t: number): Point => {
  switch (face) {
    case "front":
      return [r.x0 + (r.x1 - r.x0) * t, r.z1];
    case "back":
      return [r.x0 + (r.x1 - r.x0) * t, r.z0];
    case "left":
      return [r.x0, r.z0 + (r.z1 - r.z0) * t];
    case "right":
      return [r.x1, r.z0 + (r.z1 - r.z0) * t];
  }
};

// how far towards the furniture wall each kind's subject sits, 0 = the room's
// centre, 1 = the wall itself
const FOCUS: Record<RoomKind, number> = {
  living: 0.42,
  bedroom: 0.5,
  kitchen: 0.3,
  bath: 0.7,
  dining: 0.35,
  study: 0.6,
};

// how far inside the door the camera stands for each kind. a dining table is
// small and low, so the camera goes close to it rather than looking at it from
// across the room over a stretch of empty floor.
const AIM: Record<RoomKind, number> = {
  living: 0.5,
  bedroom: 0.5,
  kitchen: 0.5,
  bath: 0.95,
  dining: 0.9,
  study: 0.5,
};

const STAND: Record<RoomKind, number> = {
  living: 0.7,
  bedroom: 0.8,
  kitchen: 0.6,
  bath: 0.4,
  dining: 0.6,
  study: 1.0,
};

// a point part way from the room's centre towards one of its sides
const towards = (r: Rect, side: Side, t: number): Point => {
  const c = centre(r);
  switch (side) {
    case "front":
      return [c[0], c[1] + (r.z1 - c[1]) * t];
    case "back":
      return [c[0], c[1] - (c[1] - r.z0) * t];
    case "left":
      return [c[0] - (c[0] - r.x0) * t, c[1]];
    case "right":
      return [c[0] + (r.x1 - c[0]) * t, c[1]];
  }
};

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

// the middle of a room's door side, pushed into the room by `inset`
export const doorPoint = (room: Room, inset: number): Point => {
  const r = room.rect;
  switch (room.door) {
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

export const doorGap = 1.15;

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
  // the last room runs to the front edge of the plate
  rooms.push({ kind: kinds[cuts.length], rect: { x0: rx0, z0, x1: rx1, z1: EDGE }, door, face });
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

// Which room each floor opens inside. Hand-set so no two floors in a row open
// on the same kind of room, and so the shot a floor leads with is not the shot
// its neighbour leads with. Falls back to the biggest room of another kind when
// a plan does not have the listed one.
const LEAD_KIND: RoomKind[] = [
  "living", "bedroom", "kitchen", "bedroom", "living",
  "bath", "bedroom", "dining", "living", "kitchen",
  "kitchen", "study", "dining", "living", "bedroom",
  "kitchen", "living", "bedroom", "bedroom", "living",
];

// Walk the plan: in through the entry, then into every room in the order the
// hall passes them, then out through the exit. Almost every stop is inside a
// room, aimed at the wall its furniture stands against, so what the visitor
// sees is the flat rather than the corridor.
function stopsFor(plan: Plan): Stop[] {
  const stops: Stop[] = [];
  const hall = plan.hall;
  const openPlan = plan.style === "open";
  const hallEntry = inside(hall, plan.entry, openPlan ? 4.4 : ENTRY_INSET);
  const hallExit = inside(hall, plan.exit, ENTRY_INSET);

  const along = plan.entry === "front" || plan.entry === "back" ? "z" : "x";
  const sign = plan.entry === "front" || plan.entry === "right" ? -1 : 1;
  const ordered = [...plan.rooms].sort((a, b) => {
    const av = along === "z" ? cz(a.rect) : cx(a.rect);
    const bv = along === "z" ? cz(b.rect) : cx(b.rect);
    return (av - bv) * sign;
  });

  // reorder so the floor's lead room comes first, then the rest as the hall
  // passes them, so the walk still moves sensibly through the flat
  const wantLead = LEAD_KIND[plan.id % LEAD_KIND.length];
  const leadRoom =
    ordered.find((r) => r.kind === wantLead) ??
    ordered.reduce((a, b) => (w(a.rect) * d(a.rect) >= w(b.rect) * d(b.rect) ? a : b));
  const walk = [leadRoom, ...ordered.filter((r) => r !== leadRoom)];
  const first = walk[0];

  // Which floors open on the hall itself. Only the open plans, where the open
  // living space is the thing that sets the floor apart, and never two in a
  // row. Every other floor opens inside a room its own plan has.
  const hallLead = plan.style === "open";
  if (hallLead) {
    // the open floor leads on the seating group standing in the middle of the
    // open space: the camera stands on the entry side of it, about three and a
    // half metres back and a little to one side, so the frame holds the group
    // with the far wall behind it instead of bare floor and glazing
    const g = openGroup(plan);
    const off = 1.0;
    const back = 4.2;
    const clampX = (x: number) => Math.max(hall.x0 + 1.1, Math.min(hall.x1 - 1.1, x));
    const clampZ = (z: number) => Math.max(hall.z0 + 1.1, Math.min(hall.z1 - 1.1, z));
    const pos: Point =
      plan.entry === "front"
        ? [clampX(g[0] + off), clampZ(g[1] + back)]
        : plan.entry === "back"
          ? [clampX(g[0] + off), clampZ(g[1] - back)]
          : plan.entry === "left"
            ? [clampX(g[0] - back), clampZ(g[1] + off)]
            : [clampX(g[0] + back), clampZ(g[1] + off)];
    stops.push({ pos, look: g, aim: 0.15, of: "open:lead" });
  }

  // Every room is shot from its own doorway, looking across at the middle of
  // the room rather than at the wall the furniture backs onto. Aiming at the
  // furniture wall was what filled the frame with a headboard or a TV when the
  // rooms came down to the plan's size: from a metre inside the door, a bed is
  // a wall. Aiming at the middle and standing back puts floor, furniture and
  // the far wall in the same frame, which is how a room actually reads.
  // the frames were reading as half floor: with the lens at 50 degrees and the
  // aim at 1.35 m, the bottom half of every room was carpet. The aim goes up to
  // roughly 2.1 m in the room, which leaves the floor about a third of the
  // frame and gives the rest to the furniture and the far wall.
  const LOOK_H = 1.6; // what the camera aims at, above the floor
  const EYE_H = 1.6;
  const depthTo = (r: Rect, side: Side): number =>
    side === "front" || side === "back" ? r.z1 - r.z0 : r.x1 - r.x0;

  // step to one side of the doorway, so the camera looks into the room on a
  // slight diagonal. head-on, a bed or a sofa sits square across the frame and
  // the picture reads like a survey; a step off the axis gives the room depth.
  const beside = (room: Room, inset: number, sideways: number): Point => {
    const p = doorPoint(room, inset);
    switch (room.door) {
      case "front":
      case "back":
        return [p[0] + sideways, p[1]];
      default:
        return [p[0], p[1] + sideways];
    }
  };

  walk.forEach((room, i) => {
    const r = room.rect;
    const face = faceSide(room);
    const nudge = ((plan.id + i) % 3) * 0.18;
    const sideSign = (plan.id + i) % 2 === 0 ? 1 : -1;
    // the point the camera looks at: the room's middle, shifted a little
    // toward the furniture so the furniture leads the frame
    const mid = towards(r, face, 0.18);
    // Stand at most a third of the way into the room. The furniture sits in
    // the middle of these rooms, so going deeper puts the lens on the bed.
    const deepest = Math.min(
      Math.max(0.8, depthTo(r, room.door) - 1.0),
      0.34 * depthTo(r, room.door)
    );

    if (room.kind === "bath") {
      // a bathroom is small: stand in the doorway and aim diagonally at the
      // corner where the bath meets a side wall, so the bath, the vanity and
      // the mirror are all in the frame rather than one edge of the tub
      const tub = towards(r, face, 0.85);
      stops.push({ pos: beside(room, 0.6, sideSign * 0.35), look: tub, aim: EYE_H - 0.95, of: "bath:door" });
      stops.push({ pos: beside(room, Math.min(0.95, deepest), sideSign * 0.2), look: tub, aim: EYE_H - 0.95, of: "bath:in" });
      // the vanity stands on the door's side of the room, so the last frame
      // turns back towards the door wall and looks along it: the basin and the
      // mirror are what he judges a bathroom by, and the old last frame looked
      // at the tub and left them behind the camera
      // The vanity is on a side wall at mid depth, and which side depends on
      // the door and the room's face after the kit is rotated. Guessing a wall
      // put the basin out of frame three times, so the basin's own position is
      // worked out here with the same transform the bathroom kit uses, and the
      // camera stands across the room from it looking straight at it.
      const rotB = face === "back" ? 0 : face === "front" ? Math.PI : face === "left" ? Math.PI / 2 : -Math.PI / 2;
      const dirB: Record<string, [number, number]> = {
        front: [0, 1],
        back: [0, -1],
        left: [-1, 0],
        right: [1, 0],
      };
      const dB = dirB[room.door];
      const cosB = Math.cos(rotB);
      const sinB = Math.sin(rotB);
      const doorLocalX = dB[0] * cosB - dB[1] * sinB;
      const doorLocalZ = dB[0] * sinB + dB[1] * cosB;
      const doorXb = Math.abs(doorLocalX) > Math.abs(doorLocalZ) ? Math.sign(doorLocalX) : 0;
      const basinSide = doorXb !== 0 ? doorXb : plan.id % 2 === 0 ? -1 : 1;
      // the half that spans the basin's wall: a quarter-turned room runs the
      // other way, so the half comes from the other axis (the bath kit is
      // built with the same swap, so the basin and this stop agree)
      const turnedB = face === "left" || face === "right";
      const hwB = (turnedB ? r.z1 - r.z0 : r.x1 - r.x0) / 2;
      const basinLocalX = basinSide * (hwB - 0.35);
      const basinLocalZ = 0.2;
      const basinWorld: Point = [
        (r.x0 + r.x1) / 2 + basinLocalX * cosB + basinLocalZ * sinB,
        (r.z0 + r.z1) / 2 - basinLocalX * sinB + basinLocalZ * cosB,
      ];
      // the tub stands on the opposite side wall at mid depth: shoot the far
      // corner on the diagonal from the empty corner, so the vanity, the mirror
      // and the tub are all in one frame. Head on, the basin filled the middle
      // and both flanks were bare wall.
      const hdB = (turnedB ? r.x1 - r.x0 : r.z1 - r.z0) / 2;
      const tubLocalX = -basinSide * 0.3;
      const tubLocalZ = -hdB + 0.4;
      const tubWorld: Point = [
        (r.x0 + r.x1) / 2 + tubLocalX * cosB + tubLocalZ * sinB,
        (r.z0 + r.z1) / 2 - tubLocalX * sinB + tubLocalZ * cosB,
      ];
      // weighted towards the basin, not the midpoint: at the midpoint the
      // vanity sat half out of the left edge of the frame
      const lookAt: Point = [
        basinWorld[0] * 0.62 + tubWorld[0] * 0.38,
        basinWorld[1] * 0.62 + tubWorld[1] * 0.38,
      ];
      const corner: Point = [r.x0 + 0.7, r.z1 - 0.6];
      stops.push({
        pos: [Math.max(r.x0 + 0.45, Math.min(r.x1 - 0.45, corner[0])), Math.max(r.z0 + 0.45, Math.min(r.z1 - 0.45, corner[1]))],
        look: lookAt,
        aim: EYE_H - 1.15,
        of: "bath:vanity",
      });
      return;
    }

    if (room.kind === "bedroom") {
      // the bed is the subject and it is a low object: at a level aim the frame
      // went over it to the open side and left the bed cut off at the bottom.
      // Aim at the bed itself and stand back off the door line.
      // aim between the bed and the room's middle, at 1.5 m: at the bed itself
      // the frame was all bedding, and at a level aim it went over the bed to
      // the open side. This keeps the bed in the lower half and the room above it
      const bed = towards(r, face, 0.3);
      // stand at the door, not inside the room: he wants the room to read with
      // the bed in it, and a bedroom is only a few metres across
      stops.push({ pos: beside(room, 0.22, sideSign * 0.5), look: bed, aim: 0.3, of: "bedroom:door" });
      stops.push({ pos: beside(room, Math.min(0.95, deepest), sideSign * 0.18), look: bed, aim: 0.34, of: "bedroom:wide" });
      return;
    }

    if (room.kind === "kitchen") {
      // the kitchen was shot from inside the room, close and low, so the frame
      // was wall cabinets and ceiling with the worktop cut at the bottom edge.
      // Stand in the doorway at eye level and aim across the run towards the
      // glazed end, so the run, the worktop and the window read together.
      // aim at the middle of the room, not at the glazed end: on the walked
      // floor the facade is open, so aiming at the window puts the city and the
      // island in the frame instead of the kitchen
      // from the doorway the counter fills the frame. Shoot it from the two
      // corners of the door wall instead, looking diagonally along the run: the
      // run, the worktop edge and the far wall all read, and the room has depth
      stops.push({
        pos: corner(r, room.door, 0.92, 0.7),
        look: towards(r, face, 0.45),
        aim: EYE_H - 1.45,
        of: "kitchen:door",
      });
      stops.push({
        pos: corner(r, room.door, 0.1, 0.7),
        look: towards(r, face, 0.4),
        aim: EYE_H - 1.4,
        of: "kitchen:wide",
      });
      return;
    }

    stops.push({
      pos: beside(room, 0.35 + nudge * 0.3, sideSign * 0.5),
      look: mid,
      aim: EYE_H - LOOK_H,
      of: `${room.kind}:door`,
    });
    stops.push({
      pos: beside(room, deepest, sideSign * 0.15),
      look: towards(r, face, 0.4),
      aim: EYE_H - LOOK_H,
      of: `${room.kind}:wide`,
    });
  });

  // Where the walk crosses the hall between two rooms on opposite sides, add a
  // corridor stop. Without one the camera swings straight past the corner
  // between the two rooms and the frame is half wall: that was stop 06, a
  // corridor shot with a wall corner filling the right of the frame.
  const crossing: Stop[] = [];
  const straddles = (a: Stop, b: Stop) =>
    (a.pos[1] > hall.z1 && b.pos[1] < hall.z0) || (a.pos[1] < hall.z0 && b.pos[1] > hall.z1);
  for (let i = 0; i < stops.length; i++) {
    crossing.push(stops[i]);
    const next = stops[i + 1];
    if (!next || !straddles(stops[i], next)) continue;
    const mx = (stops[i].pos[0] + next.pos[0]) / 2;
    const x = Math.max(hall.x0 + 1.4, Math.min(hall.x1 - 1.4, mx));
    const midZ = (hall.z0 + hall.z1) / 2;
    // look down the longer stretch of corridor, so both walls converge and the
    // window at the end closes the frame instead of a near wall corner
    const dir = x > 0 ? -1 : 1;
    crossing.push({
      pos: [x, midZ],
      look: [dir * 5.6, midZ],
      aim: EYE_H - 1.45,
      of: "hall:cross",
    });
  }
  stops.length = 0;
  stops.push(...crossing);
  stops.push({ pos: hallExit, look: centre(hall), of: "exit" });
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

// Where the seating group stands in an open plan: in the open space, a little
// way from the entry, so the middle of the floor is a room and not a void.
// Shared with the furniture, so the camera and the sofa agree.
export const openGroup = (plan: Plan): Point => {
  const h = plan.hall;
  const dirZ = plan.entry === "front" ? -1 : plan.entry === "back" ? 1 : 0;
  const dirX = plan.entry === "left" ? 1 : plan.entry === "right" ? -1 : 0;
  return [cx(h) + dirX * 1.2, cz(h) + dirZ * 1.2];
};

export const planFor = (index: number): Plan => {
  const plan = SPECS[index % SPECS.length].make();
  plan.id = index;
  plan.stops = stopsFor(plan);
  return plan;
};

export const PLAN_COUNT = SPECS.length;
