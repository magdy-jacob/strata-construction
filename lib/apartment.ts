import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { doorGap, faceSide, openGroup, type Plan, type Room, type RoomKind, type Side } from "./plans";
import { buildPremiumLiving } from "./premium";
import { mirrorMaterial } from "./mirror";

const FLOOR_H = 3.2;
const WALL_H = FLOOR_H - 0.5;
const WALL_Y = WALL_H / 2 + 0.42;
const WALL_T = 0.16;
const PLATE = 12.6;

type GeoBag = THREE.BufferGeometry[];

function tinted(geo: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const count = geo.getAttribute("position").count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

function bx(
  out: GeoBag,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string
) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  out.push(tinted(g, color));
}

// A box with its edges rolled off, so bedding and cushions do not read as
// crates. Same rounding as the premium room's furniture, but it goes into the
// merged geometry bag instead of being a mesh of its own.
function soft(
  out: GeoBag,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string,
  r = 0.06,
  tilt: { x?: number; y?: number; z?: number } = {}
) {
  // The rounding cannot be as deep as the shape is thick. At r close to half
  // the smallest dimension the two rounded edges meet and the flat faces
  // collapse into degenerate triangles, which show up as a dashed line of
  // z-fighting along the edge - exactly what a 5 cm panel rounded at 2 cm was
  // doing on the side of the bed.
  const rr = Math.min(r, Math.min(w, h, d) * 0.45);
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  const half = new THREE.Vector3(Math.max(0, w / 2 - rr), Math.max(0, h / 2 - rr), Math.max(0, d / 2 - rr));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const cx2 = Math.max(-half.x, Math.min(half.x, v.x));
    const cy2 = Math.max(-half.y, Math.min(half.y, v.y));
    const cz2 = Math.max(-half.z, Math.min(half.z, v.z));
    const dx = v.x - cx2;
    const dy = v.y - cy2;
    const dz = v.z - cz2;
    const len = Math.hypot(dx, dy, dz);
    if (len > 0.0001) {
      const k = rr / len;
      v.set(cx2 + dx * k, cy2 + dy * k, cz2 + dz * k);
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  if (tilt.z) g.rotateZ(tilt.z);
  if (tilt.x) g.rotateX(tilt.x);
  if (tilt.y) g.rotateY(tilt.y);
  g.translate(x, y, z);
  out.push(tinted(g, color));
}

// a roll of fabric: the turned-down edge of a duvet, the fold of a throw
function roll(out: GeoBag, radius: number, len: number, x: number, y: number, z: number, color: string, alongX = true) {
  const g = new THREE.CylinderGeometry(radius, radius, len, 14, 1);
  if (alongX) g.rotateZ(Math.PI / 2);
  else g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  out.push(tinted(g, color));
}

/* ------------------------------- palettes -------------------------------- */

type Palette = {
  wall: string;
  wallWarm: string;
  plate: string;
  sofa: string;
  accent: string;
  wood: string;
  woodDark: string;
  linen: string;
  stone: string;
  fronts: string;
  islandWood: string;
  art: [string, string, string];
  runner: string;
  green: string;
  tile: string;
};

const PALETTES: Palette[] = [
  {
    wall: "#cfc6b6", wallWarm: "#c3b7a4", plate: "#8a6f52", sofa: "#5f6b6b",
    accent: "#b06a4a", wood: "#8a6a45", woodDark: "#6f5236", linen: "#e6ded0",
    stone: "#c9c3b6", fronts: "#dfd7c8", islandWood: "#8a6a45",
    art: ["#2f2c29", "#d9cdb8", "#c8b8a0"], runner: "#8d7f6d", green: "#3d5a3a",
    tile: "#cdd2d4",
  },
  {
    wall: "#c8bfae", wallWarm: "#bcae9a", plate: "#7f6647", sofa: "#5c6470",
    accent: "#a35c48", wood: "#7d5f3f", woodDark: "#5f4529", linen: "#e9e2d4",
    stone: "#cfc8ba", fronts: "#d8d0c0", islandWood: "#7f6242",
    art: ["#26282c", "#cfc3ae", "#b9a893"], runner: "#7a6f60", green: "#35502f",
    tile: "#c6cbcd",
  },
  {
    wall: "#d3c9b8", wallWarm: "#c8bca6", plate: "#93785a", sofa: "#6b6157",
    accent: "#8d6a4a", wood: "#96794f", woodDark: "#6b5233", linen: "#efe7d9",
    stone: "#c2bbae", fronts: "#e4dccb", islandWood: "#96764e",
    art: ["#33302b", "#e0d4bf", "#c9b9a1"], runner: "#8a7c6a", green: "#40573a",
    tile: "#d2d6d8",
  },
  {
    wall: "#c1b8a6", wallWarm: "#b6a894", plate: "#75604a", sofa: "#4f5b57",
    accent: "#a8563f", wood: "#7a5c3d", woodDark: "#5b4229", linen: "#e2dacb",
    stone: "#d3ccbe", fronts: "#cfc7b7", islandWood: "#6f5236",
    art: ["#242629", "#cabdA8", "#b0a08b"], runner: "#6f6455", green: "#2f4a2b",
    tile: "#c9ced1",
  },
];

// the cabinet fronts and the worktop were the whitest surfaces in the flat, so
// under the room light they went to the same cream as the walls and the joinery
// stopped reading. Take the fronts and the stone down, and leave the walls, so
// the two separate instead of merging.
const dim = (hex: string, k: number) => "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
PALETTES.forEach((pal) => {
  pal.fronts = dim(pal.fronts, 0.84);
  pal.stone = dim(pal.stone, 0.88);
  pal.linen = dim(pal.linen, 0.94);
  pal.tile = dim(pal.tile, 0.9);
});

const paletteFor = (index: number) => PALETTES[index % PALETTES.length];

function variantFor(index: number) {
  const n = index;
  return {
    cornerSofa: n % 5 === 0,
    secondArmchair: n % 4 === 1,
    floorLamp: n % 2 === 1,
    plant: true,
    bookshelf: n % 3 === 1,
    benchInHall: n % 2 === 0,
    mirrorInHall: n % 3 !== 0,
    kingBed: n % 2 === 0,
    dresser: n % 3 === 2,
    rugInBedroom: true,
    threeStools: n % 2 === 0,
    tallHood: n % 3 === 0,
    artCount: 2 + (n % 2),
    sinkRight: n % 2 === 0,
    basinSide: n % 2 === 0 ? -1 : 1,
  };
}

type Variant = ReturnType<typeof variantFor>;

/* --------------------------------- walls --------------------------------- */

type Gap = { at: number; width: number };

// an axis-aligned run of wall, with doorway gaps cut out of it
function wallRun(out: GeoBag, x0: number, z0: number, x1: number, z1: number, gaps: Gap[], color: string) {
  const horizontal = Math.abs(z1 - z0) < 0.001;
  const a = horizontal ? Math.min(x0, x1) : Math.min(z0, z1);
  const b = horizontal ? Math.max(x0, x1) : Math.max(z0, z1);
  const fixed = horizontal ? z0 : x0;
  const cuts = gaps
    .map((g) => [Math.max(a, g.at - g.width / 2), Math.min(b, g.at + g.width / 2)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((p, q) => p[0] - q[0]);

  let cursor = a;
  const emit = (s: number, e: number) => {
    if (e - s < 0.05) return;
    if (horizontal) bx(out, e - s, WALL_H, WALL_T, (s + e) / 2, WALL_Y, fixed, color);
    else bx(out, WALL_T, WALL_H, e - s, fixed, WALL_Y, (s + e) / 2, color);
  };
  for (const [s, e] of cuts) {
    if (s > cursor) emit(cursor, s);
    cursor = Math.max(cursor, e);
  }
  emit(cursor, b);
}

const onPlateEdge = (v: number) => Math.abs(Math.abs(v) - PLATE / 2) < 0.001;

// the hall's walls: interior boundaries get doorways, the entry and exit get a
// full width opening, and the plate edge stays as glass
function hallWalls(out: GeoBag, plan: Plan, color: string) {
  const { hall } = plan;
  const sides: Side[] = ["front", "back", "left", "right"];
  for (const side of sides) {
    const horizontal = side === "front" || side === "back";
    const line = side === "front" ? hall.z1 : side === "back" ? hall.z0 : side === "left" ? hall.x0 : hall.x1;
    if (onPlateEdge(line)) continue;
    const gaps: Gap[] = [];
    if (plan.entry === side || plan.exit === side) {
      const mid = horizontal ? (hall.x0 + hall.x1) / 2 : (hall.z0 + hall.z1) / 2;
      gaps.push({ at: mid, width: 2.6 });
    }
    for (const room of plan.rooms) {
      const r = room.rect;
      const shared =
        room.door === side &&
        (horizontal
          ? Math.abs((side === "front" ? r.z0 : r.z1) - line) < 0.001
          : Math.abs((side === "left" ? r.x1 : r.x0) - line) < 0.001);
      if (!shared) continue;
      gaps.push({ at: horizontal ? (r.x0 + r.x1) / 2 : (r.z0 + r.z1) / 2, width: doorGap });
    }
    if (horizontal) wallRun(out, hall.x0, line, hall.x1, line, gaps, color);
    else wallRun(out, line, hall.z0, line, hall.z1, gaps, color);
  }
}

// a room's own walls: the plate edge is glass, the door side gets a doorway,
// everything else is solid
function roomWalls(out: GeoBag, room: Room, color: string) {
  const r = room.rect;
  const sides: Side[] = ["front", "back", "left", "right"];
  for (const side of sides) {
    const horizontal = side === "front" || side === "back";
    const line = side === "front" ? r.z1 : side === "back" ? r.z0 : side === "left" ? r.x0 : r.x1;
    if (onPlateEdge(line)) continue;
    const gaps: Gap[] = [];
    if (room.door === side) {
      gaps.push({ at: horizontal ? (r.x0 + r.x1) / 2 : (r.z0 + r.z1) / 2, width: doorGap });
    }
    if (horizontal) wallRun(out, r.x0, line, r.x1, line, gaps, color);
    else wallRun(out, line, r.z0, line, r.z1, gaps, color);
  }
}

/* ------------------------------ room kits -------------------------------- */
// Kits are authored with the wall the furniture backs onto at local -z, and
// are rotated into place so the kit's back sits against the room's face side.

const rotationFor = (face: Side) =>
  face === "back" ? 0 : face === "front" ? Math.PI : face === "left" ? Math.PI / 2 : -Math.PI / 2;

// A mirror is its own mesh: it cannot go into the merged, vertex-coloured
// body, because it needs a material that reflects.
export type MirrorSpec = {
  geo: THREE.BufferGeometry;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
};

type KitArgs = {
  out: GeoBag;
  emis: GeoBag;
  screens: GeoBag;
  mirrors?: MirrorSpec[];
  p: Palette;
  v: Variant;
  hw: number;
  hd: number;
  // which way the doorway lies, in the kit's own axes: the kit is rotated to
  // put the furniture against the face wall, so the door moves with it
  doorLocal: { x: number; z: number };
};

function livingKit({ out, emis, screens, p, v, hw, hd }: KitArgs) {
  const sofaW = Math.min(2.6, hw * 2 - 1.0);
  const backZ = -hd + 0.5;
  bx(out, sofaW, 0.4, 0.95, 0, 0.62, backZ, p.sofa);
  bx(out, sofaW, 0.6, 0.22, 0, 0.86, backZ - 0.36, p.sofa);
  bx(out, 0.24, 0.5, 0.95, -sofaW / 2 + 0.12, 0.8, backZ, p.sofa);
  bx(out, 0.24, 0.5, 0.95, sofaW / 2 - 0.12, 0.8, backZ, p.sofa);
  bx(out, 0.6, 0.14, 0.6, -sofaW / 4, 0.89, backZ, p.linen);
  bx(out, 0.6, 0.14, 0.6, sofaW / 4, 0.89, backZ, p.linen);
  bx(out, 1.15, 0.06, 0.65, 0, 0.56, backZ + 1.0, p.woodDark);
  bx(out, Math.min(2.8, hw * 2 - 0.6), 0.02, 1.7, 0, 0.45, backZ + 1.1, p.accent);
  // media wall on the side, facing across the room
  bx(out, 0.24, 1.9, Math.min(2.2, hd * 2 - 1.2), -hw + 0.16, 1.35, 0, p.wood);
  bx(out, 0.1, 1.5, Math.min(2.2, hd * 2 - 1.4), -hw + 0.3, 1.9, 0, "#12161a");
  const tv = new THREE.PlaneGeometry(Math.min(2.1, hd * 2 - 1.5), 1.2);
  tv.rotateY(Math.PI / 2);
  tv.translate(-hw + 0.36, 1.9, 0);
  screens.push(tv);
  bx(out, 0.3, 0.42, Math.min(1.9, hd * 2 - 1.6), -hw + 0.42, 0.62, 0, p.woodDark);
  if (v.cornerSofa) {
    bx(out, 0.95, 0.4, 1.5, -hw + 0.75, 0.62, backZ + 0.9, p.sofa);
    bx(out, 0.6, 0.14, 0.6, -hw + 0.75, 0.89, backZ + 1.1, p.linen);
  }
  if (v.secondArmchair) {
    bx(out, 0.9, 0.4, 0.9, hw - 1.0, 0.62, backZ + 1.5, p.accent);
    bx(out, 0.9, 0.5, 0.2, hw - 1.0, 0.85, backZ + 1.05, p.accent);
  }
  if (v.plant) {
    bx(out, 0.42, 0.4, 0.42, hw - 0.55, 0.6, -hd + 0.55, "#6d6155");
    bx(out, 0.5, 0.5, 0.5, hw - 0.55, 1.0, -hd + 0.55, p.green);
    bx(out, 0.34, 0.42, 0.34, hw - 0.55, 1.42, -hd + 0.55, p.green);
  }
  if (v.floorLamp) {
    bx(out, 0.05, 1.5, 0.05, -hw + 0.7, 1.15, backZ + 1.9, "#3a3632");
    bx(out, 0.42, 0.28, 0.42, -hw + 0.7, 1.95, backZ + 1.9, p.linen);
    const shade = new THREE.PlaneGeometry(0.4, 0.26);
    shade.rotateX(Math.PI / 2);
    shade.translate(-hw + 0.7, 1.82, backZ + 1.9);
    emis.push(shade);
  }
  // art over the sofa
  bx(out, Math.min(1.6, hw * 2 - 1.2), 1.0, 0.05, 0, 1.95, -hd + 0.1, p.art[0]);
  bx(out, Math.min(1.45, hw * 2 - 1.35), 0.86, 0.04, 0, 1.95, -hd + 0.14, p.art[1]);
}

function bedroomKit({ out, p, v, hw, hd, doorLocal }: KitArgs) {
  const bedW = Math.min(v.kingBed ? 1.9 : 1.6, hw * 2 - 1.4);
  // the bed is pushed away from the doorway so there is a walkway along the
  // side you come in on, rather than a bed across the door
  const doorX = Math.abs(doorLocal.x) > Math.abs(doorLocal.z) ? Math.sign(doorLocal.x) : 0;
  const aisle = Math.max(0, Math.min(0.75, hw - bedW / 2 - 0.95));
  const bedX = doorX !== 0 ? -doorX * aisle : 0;
  const cz = -hd + 1.2;
  const bedD = 2.0;
  const floorY = 0.44;
  const head = cz - bedD / 2;

  // A bed read as a stack of slabs because every part of it was a hard box.
  // Bedding is soft: the pillows are rounded and sit at an angle against the
  // headboard, the duvet is one surface with a rolled turn-down edge, and the
  // throw folds over the foot with a roll of its own.
  const duvetCol = "#efe8db";
  const sheetCol = "#f6f1e6";
  soft(out, bedW - 0.16, 0.13, bedD - 0.34, bedX, floorY + 0.07, cz, p.woodDark, 0.02);
  soft(out, bedW, 0.17, bedD - 0.16, bedX, floorY + 0.22, cz, p.wood, 0.03);
  soft(out, bedW - 0.04, 0.24, bedD - 0.26, bedX, floorY + 0.42, cz, p.linen, 0.09);
  // the duvet: one continuous surface from below the pillows to the foot,
  // hanging a little over both sides and the end
  const duvetD = bedD - 0.58;
  const duvetZ = head + 0.46 + duvetD / 2;
  const duvetW = bedW + 0.14;
  const duvetTop = floorY + 0.62 + 0.085;
  soft(out, duvetW, 0.17, duvetD, bedX, floorY + 0.62, duvetZ, duvetCol, 0.075);
  // folds: soft ridges running the length of the bed, each with a shadow line
  // beside it, so the top is cloth that was pulled straight rather than a box
  // with rounded edges. The third one breaks early at the foot, so the surface
  // is not striped evenly.
  // Low and uneven: a duvet pulled straight has soft rises a couple of
  // centimetres high that wander across the bed, not three ribs of equal
  // height running the whole length. Heights, widths, offsets and the lean
  // all differ, and each one fades out before the foot.
  const folds: Array<[number, number, number, number, number, number]> = [
    // across the bed, width, height, lean, how much of the length it covers,
    // how far along the bed it sits
    [-0.31, 0.3, 0.021, 0.09, 0.3, -0.12],
    [-0.02, 0.34, 0.026, -0.06, 0.22, 0.06],
    [0.26, 0.26, 0.018, 0.04, 0.4, -0.18],
    [0.12, 0.18, 0.014, -0.12, 0.52, 0.2],
  ];
  for (const [fx, fw, fh, lean, trim, shift] of folds) {
    soft(out, fw, fh, duvetD - trim, bedX + fx * bedW, duvetTop + fh * 0.2, duvetZ + shift, "#f6f0e5", fh * 0.5, { y: lean });
    soft(out, 0.03, 0.008, duvetD - trim - 0.1, bedX + fx * bedW + fw * 0.55, duvetTop + 0.003, duvetZ + shift, "#e4dbcb", 0.004);
  }
  // dropped over both sides and the foot: the duvet has weight, the mattress
  // edge is not a cut line, and the drop has a fold of its own
  for (const s2 of [-1, 1]) {
    const ex = bedX + s2 * (duvetW / 2 + 0.012);
    soft(out, 0.05, 0.4, duvetD - 0.02, ex, duvetTop - 0.195, duvetZ, duvetCol, 0.012, { z: s2 * 0.06 });
    soft(out, 0.026, 0.3, 0.14, ex + s2 * 0.034, duvetTop - 0.24, duvetZ - duvetD * 0.2, "#e6ddcc", 0.008, { z: s2 * 0.06 });
    soft(out, 0.026, 0.26, 0.12, ex + s2 * 0.032, duvetTop - 0.22, duvetZ + duvetD * 0.24, "#e6ddcc", 0.008, { z: s2 * 0.06 });
  }
  soft(out, duvetW + 0.02, 0.4, 0.05, bedX, duvetTop - 0.195, duvetZ + duvetD / 2 + 0.014, duvetCol, 0.02, { x: -0.05 });
  soft(out, duvetW * 0.42, 0.3, 0.026, bedX - duvetW * 0.17, duvetTop - 0.22, duvetZ + duvetD / 2 + 0.032, "#e6ddcc", 0.012, { x: -0.05 });
  // the top edge turned down over the duvet: a roll, not a lip
  roll(out, 0.055, bedW + 0.1, bedX, floorY + 0.7, head + 0.5, sheetCol);
  soft(out, bedW + 0.1, 0.05, 0.26, bedX, floorY + 0.73, head + 0.62, sheetCol, 0.02);
  // a throw folded over the foot, with the fold rolled
  // a wool throw in the palette's runner tone, folded over the foot: the accent
  // colour was so saturated that the throw read as a plastic sheet
  soft(out, bedW + 0.16, 0.07, 0.5, bedX, floorY + 0.7, cz + bedD / 2 - 0.36, p.runner, 0.025);
  roll(out, 0.028, bedW + 0.14, bedX, floorY + 0.74, cz + bedD / 2 - 0.6, p.runner);
  // pillows: rounded, squashed, and turned a little off the axis so the bed is
  // not a plan drawing
  for (const s2 of [-1, 1]) {
    // a pillow is wide and flat with a soft edge, not a bolster: shallow
    // depth, small corner radius, and only a slight lean back on the headboard
    soft(out, bedW / 2 - 0.08, 0.19, 0.38, bedX + s2 * (bedW / 4), floorY + 0.71, head + 0.4, sheetCol, 0.065, {
      x: -0.13,
      y: s2 * 0.07,
    });
    soft(out, bedW / 2 - 0.14, 0.15, 0.3, bedX + s2 * (bedW / 4 + 0.02), floorY + 0.86, head + 0.34, "#f1ebde", 0.055, {
      x: -0.2,
      y: s2 * 0.1,
    });
  }
  // a small cushion in the middle, so the pillows are a group and not a pair
  soft(out, 0.44, 0.13, 0.26, bedX, floorY + 0.79, head + 0.6, p.accent, 0.06, { x: -0.18 });
  // upholstered headboard: a panel with two seams and a timber cap rail
  soft(out, bedW + 0.3, 1.12, 0.12, bedX, floorY + 0.6, head - 0.05, p.sofa, 0.045);
  bx(out, 0.02, 1.04, 0.13, bedX - bedW / 4, floorY + 0.6, head - 0.045, p.woodDark);
  bx(out, 0.02, 1.04, 0.13, bedX + bedW / 4, floorY + 0.6, head - 0.045, p.woodDark);
  bx(out, bedW + 0.34, 0.06, 0.15, bedX, floorY + 1.19, head - 0.05, p.wood);
  // bedside tables, each with a lamp: a base, a stem and a shade
  for (const s2 of [-1, 1]) {
    const nx = bedX + s2 * (bedW / 2 + 0.34);
    soft(out, 0.5, 0.44, 0.44, nx, floorY + 0.22, head + 0.3, p.wood, 0.02);
    bx(out, 0.54, 0.04, 0.48, nx, floorY + 0.46, head + 0.3, p.stone);
    bx(out, 0.03, 0.14, 0.12, nx, floorY + 0.34, head + 0.53, p.woodDark);
    const base = new THREE.CylinderGeometry(0.085, 0.1, 0.03, 16);
    base.translate(nx, floorY + 0.5, head + 0.3);
    out.push(tinted(base, "#8f8a80"));
    const stem = new THREE.CylinderGeometry(0.014, 0.014, 0.26, 10);
    stem.translate(nx, floorY + 0.64, head + 0.3);
    out.push(tinted(stem, "#8f8a80"));
    const shade = new THREE.CylinderGeometry(0.085, 0.125, 0.17, 18, 1, true);
    shade.translate(nx, floorY + 0.85, head + 0.3);
    out.push(tinted(shade, p.linen));
  }
  const wardrobeX = doorX !== 0 ? -doorX * (hw - 0.5) : hw - 0.5;
  bx(out, 1.2, 2.0, 0.55, wardrobeX, 1.4, -hd + 1.2, p.wood);
  bx(out, 0.03, 1.9, 0.5, wardrobeX, 1.4, -hd + 1.5, p.woodDark);
  bx(out, 0.03, 1.86, 0.02, wardrobeX, 1.4, -hd + 1.53, p.stone);
  if (v.dresser) {
    bx(out, 1.4, 0.8, 0.5, 0, 0.82, hd - 0.45, p.wood);
    bx(out, 1.44, 0.05, 0.52, 0, 1.24, hd - 0.45, p.stone);
  }
  if (v.rugInBedroom) bx(out, 2.4, 0.02, 1.5, 0, 0.45, cz + 0.9, p.runner);
  bx(out, Math.min(1.3, hw * 2 - 1.4), 0.8, 0.05, 0, 2.0, -hd + 0.1, p.art[0]);
  bx(out, Math.min(1.15, hw * 2 - 1.55), 0.66, 0.04, 0, 2.0, -hd + 0.14, p.art[2]);
}

function kitchenKit({ out, emis, p, v, hw, hd }: KitArgs) {
  const runW = Math.min(3.0, hw * 2 - 1.0);
  const runZ = -hd + 0.36;
  bx(out, runW, 0.82, 0.66, 0, 0.81, runZ, p.stone);
  bx(out, runW + 0.1, 0.06, 0.74, 0, 1.25, runZ + 0.02, p.stone);
  // the run read as a plain slab: give it a toe kick in shadow, four door
  // fronts with shadow gaps between them, and a bar handle on each
  bx(out, runW - 0.1, 0.09, 0.06, 0, 0.44, runZ + 0.3, "#2b2b2e");
  const doorW = (runW - 0.06) / 4;
  for (let d = 0; d < 4; d++) {
    const dx = -runW / 2 + 0.03 + doorW * (d + 0.5);
    bx(out, doorW - 0.02, 0.66, 0.03, dx, 0.83, runZ + 0.34, p.fronts);
    bx(out, doorW - 0.16, 0.02, 0.02, dx, 1.08, runZ + 0.36, "#8f887c");
  }
  // a stone splashback between the worktop and the wall cabinets
  bx(out, runW, 0.34, 0.02, 0, 1.45, -hd + 0.04, p.tile);
  bx(out, runW, 0.6, 0.04, 0, 1.58, -hd + 0.08, p.fronts);
  // wall cabinets: a carcass with three glazed doors hung on it. Each door is
  // its own framed panel standing a few millimetres clear of the next, over a
  // dark recess cut across the carcass face - the shadow gap is what makes a
  // run of joinery read as doors instead of one painted slab.
  bx(out, runW, 0.62, 0.36, 0, 2.14, -hd + 0.2, p.wood);
  bx(out, runW - 0.02, 0.57, 0.02, 0, 2.14, -hd + 0.385, "#1d1d1b");
  const cabW = runW / 3;
  for (let d = 0; d < 3; d++) {
    const dx = (d - 1) * cabW;
    const dw = cabW - 0.03;
    const zf = -hd + 0.4;
    bx(out, 0.05, 0.52, 0.03, dx - dw / 2 + 0.025, 2.14, zf, p.fronts);
    bx(out, 0.05, 0.52, 0.03, dx + dw / 2 - 0.025, 2.14, zf, p.fronts);
    bx(out, dw - 0.1, 0.05, 0.03, dx, 2.375, zf, p.fronts);
    bx(out, dw - 0.1, 0.05, 0.03, dx, 1.905, zf, p.fronts);
    // the glass sits behind the frame, with a shelf line showing through it
    bx(out, dw - 0.1, 0.42, 0.012, dx, 2.14, zf - 0.014, "#b9c6c9");
    bx(out, dw - 0.12, 0.018, 0.02, dx, 2.1, zf - 0.01, p.woodDark);
    bx(out, 0.014, 0.09, 0.014, dx + dw / 2 - 0.055, 2.03, zf + 0.024, "#8f887c");
  }
  // tall pantry in the corner, so the run ends on a full-height mass
  bx(out, 0.62, 2.3, 0.66, -hw + 0.34, 1.58, -hd + 0.35, p.wood);
  bx(out, 0.6, 1.1, 0.03, -hw + 0.34, 2.0, -hd + 0.68, p.fronts);
  bx(out, 0.6, 1.1, 0.03, -hw + 0.34, 0.9, -hd + 0.68, p.fronts);
  bx(out, 0.16, 0.02, 0.03, -hw + 0.5, 1.5, -hd + 0.7, "#8f887c");
  // hob and sink on the run
  bx(out, 0.62, 0.02, 0.5, -runW * 0.22, 1.29, runZ + 0.02, "#1b1e22");
  const sinkX = runW * (v.sinkRight ? 0.26 : -0.4);
  bx(out, 0.5, 0.03, 0.4, sinkX, 1.27, runZ + 0.02, "#b9bdc2");
  bx(out, 0.05, 0.28, 0.05, sinkX, 1.42, runZ - 0.2, "#b9bdc2");
  // fridge in the far corner
  bx(out, 0.72, 1.9, 0.72, hw - 0.55, 1.35, -hd + 0.55, "#9aa0a8");
  // island parallel to the run, with fronts, worktop, hood and stools
  const islW = Math.min(1.8, hw * 2 - 2.4);
  const islZ = -hd + 2.5;
  bx(out, islW, 0.84, 0.9, 0, 0.82, islZ, p.islandWood);
  bx(out, islW + 0.14, 0.06, 1.02, 0, 1.27, islZ, p.stone);
  for (const t of [-0.33, 0, 0.33]) {
    bx(out, 0.02, 0.76, 0.03, islW * t, 0.8, islZ + 0.47, p.woodDark);
  }
  const hoodY = v.tallHood ? 2.34 : 2.24;
  bx(out, Math.min(0.86, islW), 0.16, 0.62, 0, hoodY, islZ, "#8d9298");
  bx(out, 0.34, v.tallHood ? 0.66 : 0.46, 0.34, 0, hoodY + 0.4, islZ, "#8d9298");
  const lamp = new THREE.PlaneGeometry(0.5, 0.3);
  lamp.rotateX(Math.PI / 2);
  lamp.translate(0, hoodY - 0.1, islZ);
  emis.push(lamp);
  const stools = v.threeStools ? [-0.5, 0, 0.5] : [-0.4, 0.4];
  for (const t of stools) {
    if (Math.abs(t * islW) > islW / 2 + 0.2) continue;
    bx(out, 0.36, 0.06, 0.36, t * islW, 0.86, islZ + 0.85, p.accent);
    bx(out, 0.07, 0.42, 0.07, t * islW, 0.62, islZ + 0.85, p.woodDark);
    bx(out, 0.3, 0.05, 0.3, t * islW, 0.66, islZ + 0.85, p.woodDark);
  }
}

function bathKit({ out, emis, mirrors, p, v, hw, hd, doorLocal }: KitArgs) {
  // warm stone tile rather than a flat cool colour: at this size the surface is
  // what sells the room, not the fittings
  // the room was reading as a white box: tile, tub and floor all sat at the
  // same near-white under the room light, so nothing held an edge. The tile is
  // taken down to a real stone tone and the fittings stay light against it.
  const floorTile = "#8f8271";
  const wallTile = "#b0a190";
  const bandTile = "#7d7062";
  bx(out, hw * 2 - 0.2, 0.02, hd * 2 - 0.2, 0, 0.45, 0, floorTile);
  // tiled walls up to the ceiling, with a darker band at dado height and grout
  // lines across it, so the room reads as tiled from the doorway
  const tileTop = FLOOR_H - 0.05;
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
    const wx = nx !== 0 ? nx * (hw - 0.015) : 0;
    const wz = nz !== 0 ? nz * (hd - 0.015) : 0;
    const w = nx !== 0 ? 0.03 : hw * 2 - 0.03;
    const d = nz !== 0 ? 0.03 : hd * 2 - 0.03;
    bx(out, w, tileTop - 0.45, d, wx, 0.45 + (tileTop - 0.45) / 2, wz, wallTile);
    bx(out, w + 0.005, 0.12, d + 0.005, wx, 1.15, wz, bandTile);
    // joints, so the wall reads as tiled rather than painted: half-metre
    // courses down each wall and one horizontal course above the dado. Without
    // these the wall tile is a flat colour at the size he looks at it.
    const g = 0.014;
    const gy = 0.45 + (tileTop - 0.45) / 2;
    const gh = tileTop - 0.45;
    const off = 0.008;
    if (nz !== 0) {
      for (let s2 = -hw + 0.5; s2 < hw - 0.1; s2 += 0.5) {
        bx(out, g, gh, g, s2, gy, wz - nz * off, bandTile);
      }
      bx(out, hw * 2 - 0.03, g, g, 0, 1.72, wz - nz * off, bandTile);
    } else {
      for (let s2 = -hd + 0.5; s2 < hd - 0.1; s2 += 0.5) {
        bx(out, g, gh, g, wx - nx * off, gy, s2, bandTile);
      }
      bx(out, g, g, hd * 2 - 0.03, wx - nx * off, 1.72, 0, bandTile);
    }
  }
  // grout lines on the floor, laid in both directions
  for (let i = -2; i <= 2; i++) {
    bx(out, hw * 2 - 0.2, 0.004, 0.012, 0, 0.462, i * 0.42, bandTile);
    bx(out, 0.012, 0.004, hd * 2 - 0.2, i * 0.42, 0.462, 0, bandTile);
  }
  // the doorway looks at the side of the room rather than down its length, so
  // the tub slides off the axis and the vanity sits on the door side: coming in
  // you see the bath, the basin and the mirror instead of a bare wall
  const doorX = Math.abs(doorLocal.x) > Math.abs(doorLocal.z) ? Math.sign(doorLocal.x) : 0;
  const tubX = doorX !== 0 ? -doorX * 0.3 : 0;
  const tubW = Math.min(1.7, hw * 2 - 1.2);
  const tubZ = -hd + 0.4;
  // A tub with a basin in it, not a block with a rim laid on top. The old one
  // was solid, so the water sat a hand's width under the edge and the whole
  // thing read as a tray; this is a shell with an interior 0.54 m deep, and
  // the water line low enough that the inside of the near wall shows from the
  // doorway.
  const tubY = 0.45;
  const tubTop = 1.02;
  const tubD = 0.72;
  const tubT = 0.1;
  const tubMid = (tubY + tubTop) / 2;
  const inX = tubW - tubT * 2;
  const inZ = tubD - tubT * 2;
  bx(out, tubW, tubTop - tubY, tubT, tubX, tubMid, tubZ - tubD / 2 + tubT / 2, p.stone);
  bx(out, tubW, tubTop - tubY, tubT, tubX, tubMid, tubZ + tubD / 2 - tubT / 2, p.stone);
  bx(out, tubT, tubTop - tubY, tubD, tubX - tubW / 2 + tubT / 2, tubMid, tubZ, p.stone);
  bx(out, tubT, tubTop - tubY, tubD, tubX + tubW / 2 - tubT / 2, tubMid, tubZ, p.stone);
  // the inside faces in enamel rather than stone, so the depth is visible
  bx(out, inX, tubTop - tubY - 0.02, 0.016, tubX, tubMid, tubZ - tubD / 2 + tubT, "#ece7dc");
  bx(out, inX, tubTop - tubY - 0.02, 0.016, tubX, tubMid, tubZ + tubD / 2 - tubT, "#ece7dc");
  bx(out, 0.016, tubTop - tubY - 0.02, inZ, tubX - tubW / 2 + tubT, tubMid, tubZ, "#ece7dc");
  bx(out, 0.016, tubTop - tubY - 0.02, inZ, tubX + tubW / 2 - tubT, tubMid, tubZ, "#ece7dc");
  // the floor of the basin and the water standing in it
  bx(out, inX, 0.06, inZ, tubX, tubY + 0.03, tubZ, "#ded9cd");
  bx(out, inX - 0.03, 0.014, inZ - 0.03, tubX, tubY + 0.18, tubZ, "#8fb2b8");
  const drain = new THREE.CylinderGeometry(0.045, 0.045, 0.02, 14);
  drain.translate(tubX, tubY + 0.066, tubZ);
  out.push(tinted(drain, "#9aa0a8"));
  // the rim, proud of the shell by a centimetre all round
  bx(out, tubW + 0.02, 0.055, 0.1, tubX, tubTop - 0.02, tubZ - tubD / 2 + 0.05, p.tile);
  bx(out, tubW + 0.02, 0.055, 0.1, tubX, tubTop - 0.02, tubZ + tubD / 2 - 0.05, p.tile);
  bx(out, 0.1, 0.055, tubD - 0.1, tubX - tubW / 2 + 0.04, tubTop - 0.02, tubZ, p.tile);
  bx(out, 0.1, 0.055, tubD - 0.1, tubX + tubW / 2 - 0.04, tubTop - 0.02, tubZ, p.tile);
  // the tap stands on the rim at the far end
  bx(out, 0.09, 0.24, 0.09, tubX + tubW / 2 - 0.2, tubTop + 0.09, tubZ, "#9aa0a8");
  bx(out, 0.2, 0.05, 0.06, tubX + tubW / 2 - 0.31, tubTop + 0.2, tubZ, "#9aa0a8");
  // basin on the side wall with a mirror over it
  const basinSide = doorX !== 0 ? doorX : v.basinSide;
  const sx = basinSide * (hw - 0.35);
  // a proper vanity instead of a slab on a crate: plinth, carcass with two
  // door fronts and bar handles, a stone top, and a vessel basin with a tap
  // 5 mm proud of the carcass: flush on its face the door's back panel and the
  // carcass front were coplanar and the pair flickered
  const front = sx - basinSide * 0.265;
  bx(out, 0.5, 0.1, 0.9, sx, 0.5, 0.2, "#3f3a34");
  bx(out, 0.5, 0.66, 0.9, sx, 0.88, 0.2, p.wood);
  for (const dz of [-0.23, 0.23]) {
    bx(out, 0.02, 0.6, 0.42, front, 0.88, 0.2 + dz, p.fronts);
    bx(out, 0.03, 0.02, 0.16, front - basinSide * 0.02, 1.09, 0.2 + dz, "#8b9098");
  }
  bx(out, 0.58, 0.07, 0.98, sx, 1.25, 0.2, p.stone);
  const bowl = new THREE.CylinderGeometry(0.19, 0.15, 0.15, 20);
  bowl.translate(sx, 1.36, 0.2);
  out.push(tinted(bowl, "#f4f2ed"));
  const bowlIn = new THREE.CylinderGeometry(0.155, 0.135, 0.02, 20);
  bowlIn.translate(sx, 1.42, 0.2);
  out.push(tinted(bowlIn, "#cfcac1"));
  // a taller tap that reads against the wall: at counter height the spout was a
  // nub behind the bowl
  bx(out, 0.05, 0.34, 0.05, sx + basinSide * 0.24, 1.45, 0.2, "#9aa0a8");
  bx(out, 0.2, 0.045, 0.05, sx + basinSide * 0.14, 1.6, 0.2, "#9aa0a8");
  // tiled splashback behind the vanity, so the wall it stands against reads as
  // a bathroom wall and not bare plaster
  bx(out, 0.06, 0.95, 1.55, sx + basinSide * 0.24, 1.33, 0.2, "#8d8779");
  // mirror with a frame and a light bar over the vanity, lifted clear of the
  // worktop: sitting on the stone it read as a mirror leaning on the counter
  bx(out, 0.05, 0.86, 0.8, sx + basinSide * 0.18, 1.95, 0.2, "#2f2c29");
  // the glass is its own mesh, not a coloured panel: it reflects the room it
  // hangs in (lib/mirror.ts bakes the room into it when the walk arrives)
  if (mirrors) {
    const g = new THREE.PlaneGeometry(0.7, 0.76);
    g.rotateY((-basinSide * Math.PI) / 2);
    const mx = sx + basinSide * 0.15;
    g.translate(mx, 1.95, 0.2);
    mirrors.push({
      geo: g,
      pos: new THREE.Vector3(mx, 1.95, 0.2),
      normal: new THREE.Vector3(-basinSide, 0, 0),
    });
  }
  bx(out, 0.09, 0.05, 0.56, sx + basinSide * 0.16, 2.44, 0.2, "#cfd6d9");
  // wc
  bx(out, 0.42, 0.4, 0.55, -basinSide * (hw - 0.45), 0.62, -hd + 1.5, "#e8e6e1");
  bx(out, 0.42, 0.3, 0.2, -basinSide * (hw - 0.45), 0.95, -hd + 1.28, "#e8e6e1");
  // towel rail on its brackets with a towel over it: mounted off the wall on
  // nothing, the old rail read as a bar floating in the middle of the room
  for (const dz of [-0.38, 0.38]) bx(out, 0.16, 0.04, 0.04, -hw + 0.09, 1.4, 1.0 + dz, "#8b9098");
  bx(out, 0.05, 0.05, 0.86, -hw + 0.16, 1.4, 1.0, "#8b9098");
  bx(out, 0.04, 0.5, 0.44, -hw + 0.18, 1.16, 0.82, p.linen);
  // a glass shower screen and a tiled band, so the room reads as a bathroom
  // from the doorway and not just a tub against a wall
  bx(out, 0.04, 1.9, Math.min(1.2, hd * 2 - 0.9), hw - 0.12, 1.35, -hd + 0.9, "#c9d6da");
  bx(out, Math.min(1.4, hw * 2 - 0.6), 1.1, 0.03, 0, 1.05, -hd + 0.05, p.tile);
  bx(out, 0.03, 1.1, Math.min(1.4, hd * 2 - 0.6), -hw + 0.05, 1.05, -hd + 0.7, p.tile);
  // a bath mat and a stool, so the floor is not bare
  bx(out, 0.9, 0.02, 0.5, 0, 0.47, -hd + 1.15, p.linen);
  bx(out, 0.42, 0.42, 0.42, hw - 0.5, 0.66, hd - 0.55, p.wood);
  const light = new THREE.PlaneGeometry(0.42, 0.24);
  light.rotateX(Math.PI / 2);
  light.translate(0, FLOOR_H - 0.16, 0);
  emis.push(light);
  // a warm fitting over the basin as well, so the room is not lit cold and flat
  const warm = new THREE.PlaneGeometry(0.34, 0.34);
  warm.rotateX(Math.PI / 2);
  warm.translate(sx - basinSide * 0.1, FLOOR_H - 0.2, 0.2);
  emis.push(warm);
}

function diningKit({ out, emis, p, v, hw, hd }: KitArgs) {
  const tw = Math.min(1.7, hw * 2 - 1.6);
  bx(out, tw, 0.07, 1.0, 0, 0.76, 0, p.wood);
  for (const dx of [-tw / 2 + 0.2, tw / 2 - 0.2]) {
    for (const dz of [-0.38, 0.38]) bx(out, 0.08, 0.74, 0.08, dx, 0.4, dz, p.woodDark);
  }
  const seats: Array<[number, number]> = [
    [-tw / 4, -0.8], [tw / 4, -0.8], [-tw / 4, 0.8], [tw / 4, 0.8],
    [-tw / 2 - 0.25, 0], [tw / 2 + 0.25, 0],
  ];
  for (const [dx, dz] of seats) {
    if (Math.abs(dx) > hw - 0.35 || Math.abs(dz) > hd - 0.35) continue;
    bx(out, 0.44, 0.06, 0.44, dx, 0.45, dz, p.accent);
    bx(out, 0.44, 0.44, 0.06, dx, 0.68, dz + Math.sign(dz) * 0.19, p.accent);
    bx(out, 0.06, 0.44, 0.44, dx + Math.sign(dx) * 0.19, 0.68, dz, p.accent);
  }
  bx(out, Math.min(1.4, hw * 2 - 1.2), 0.8, 0.4, 0, 0.8, -hd + 0.3, p.wood);
  bx(out, 0.3, 0.4, 0.3, 0, 0.98, 0, p.green);
  // something on the wall behind the table, so the dining room reads as one
  bx(out, Math.min(1.5, hw * 2 - 1.2), 0.9, 0.05, 0, 1.85, -hd + 0.1, p.art[0]);
  bx(out, Math.min(1.35, hw * 2 - 1.35), 0.76, 0.04, 0, 1.85, -hd + 0.14, p.art[1]);
  // a rug under the table
  bx(out, Math.min(2.6, hw * 2 - 0.5), 0.02, Math.min(1.8, hd * 2 - 0.5), 0, 0.452, 0, p.runner);
  const pendant = new THREE.PlaneGeometry(0.5, 0.5);
  pendant.rotateX(Math.PI / 2);
  pendant.translate(0, 2.1, 0);
  emis.push(pendant);
}

function studyKit({ out, screens, p, v, hw, hd }: KitArgs) {
  const dw = Math.min(1.8, hw * 2 - 1.2);
  bx(out, dw, 0.06, 0.7, 0, 0.76, -hd + 0.45, p.wood);
  bx(out, 0.1, 0.72, 0.6, -dw / 2 + 0.15, 0.38, -hd + 0.45, p.woodDark);
  bx(out, 0.1, 0.72, 0.6, dw / 2 - 0.15, 0.38, -hd + 0.45, p.woodDark);
  bx(out, 0.5, 0.07, 0.5, 0, 0.46, -hd + 1.25, p.accent);
  bx(out, 0.5, 0.5, 0.07, 0, 0.7, -hd + 1.48, p.accent);
  bx(out, 0.5, 0.36, 0.05, 0, 0.98, -hd + 0.28, "#1b1e22");
  const monitor = new THREE.PlaneGeometry(0.44, 0.3);
  monitor.translate(0, 0.98, -hd + 0.32);
  screens.push(monitor);
  bx(out, 0.4, 1.9, Math.min(1.6, hd * 2 - 1.4), hw - 0.24, 1.4, 0.4, p.wood);
  for (let s = 0; s < 4; s++) {
    bx(out, 0.36, 0.04, Math.min(1.5, hd * 2 - 1.5), hw - 0.24, 0.6 + s * 0.44, 0.4, p.woodDark);
  }
  if (v.plant) {
    bx(out, 0.4, 0.4, 0.4, -hw + 0.5, 0.6, hd - 0.6, "#6d6155");
    bx(out, 0.46, 0.5, 0.46, -hw + 0.5, 1.02, hd - 0.6, p.green);
  }
}

const KITS: Record<RoomKind, (a: KitArgs) => void> = {
  living: livingKit,
  bedroom: bedroomKit,
  kitchen: kitchenKit,
  bath: bathKit,
  dining: diningKit,
  study: studyKit,
};

/* ------------------------------ assembly --------------------------------- */

function hallFurniture(out: GeoBag, emis: GeoBag, plan: Plan, p: Palette, v: Variant) {
  const h = plan.hall;
  const hw = (h.x1 - h.x0) / 2;
  const hd = (h.z1 - h.z0) / 2;
  const cxh = (h.x0 + h.x1) / 2;
  const czh = (h.z0 + h.z1) / 2;
  const along = hw > hd ? "x" : "z";
  const len = along === "x" ? hw * 2 : hd * 2;
  const narrow = along === "x" ? hd : hw;

  // a runner down the middle of the hall
  if (along === "x") bx(out, len - 1.6, 0.02, Math.min(1.6, narrow * 1.4), cxh, 0.45, czh, p.runner);
  else bx(out, Math.min(1.6, narrow * 1.4), 0.02, len - 1.6, cxh, 0.45, czh, p.runner);

  // console and coat rail at the entry end
  const entryZ = plan.entry === "front" ? h.z1 : plan.entry === "back" ? h.z0 : czh;
  const entryX = plan.entry === "left" ? h.x0 : plan.entry === "right" ? h.x1 : cxh;
  if (plan.entry === "front" || plan.entry === "back") {
    bx(out, Math.min(1.5, hw * 2 - 0.6), 0.08, 0.4, cxh, 0.78, entryZ - Math.sign(entryZ) * 1.6, p.wood);
    bx(out, 0.1, 0.76, 0.1, cxh - 0.5, 0.42, entryZ - Math.sign(entryZ) * 1.6, p.woodDark);
    bx(out, 0.1, 0.76, 0.1, cxh + 0.5, 0.42, entryZ - Math.sign(entryZ) * 1.6, p.woodDark);
    if (v.mirrorInHall) {
      bx(out, 0.9, 1.0, 0.05, cxh, 1.75, entryZ - Math.sign(entryZ) * 2.4, "#2f2c29");
      bx(out, 0.76, 0.86, 0.03, cxh, 1.75, entryZ - Math.sign(entryZ) * 2.36, "#9fb0b8");
    }
  } else {
    bx(out, 0.4, 0.08, Math.min(1.5, hd * 2 - 0.6), entryX - Math.sign(entryX) * 1.6, 0.78, czh, p.wood);
    bx(out, 0.1, 0.76, 0.1, entryX - Math.sign(entryX) * 1.6, 0.42, czh - 0.5, p.woodDark);
    bx(out, 0.1, 0.76, 0.1, entryX - Math.sign(entryX) * 1.6, 0.42, czh + 0.5, p.woodDark);
  }
  // An open plan needs a room standing in the middle of it: a rug, a sofa with
  // its back to the entry, a coffee table, two chairs facing the sofa and a
  // media unit on the far side. Without it the open floor is a void the camera
  // can only look across.
  if (plan.style === "open") {
    const [gx, gz] = openGroup(plan);
    const dirZ = plan.entry === "front" ? -1 : plan.entry === "back" ? 1 : 0;
    const dirX = plan.entry === "left" ? 1 : plan.entry === "right" ? -1 : 0;
    // local frame: a = across the room, b = away from the entry
    const rx = -dirZ;
    const rz = dirX;
    const put = (a: number, y: number, b: number, sA: number, sy: number, sB: number, color: string) => {
      const x = gx + rx * a + dirX * b;
      const z = gz + rz * a + dirZ * b;
      const sx = Math.abs(rx) > 0 ? sA : sB;
      const sz = Math.abs(rx) > 0 ? sB : sA;
      bx(out, sx, sy, sz, x, y, z, color);
    };
    put(0, 0.452, 0, 3.4, 0.02, 2.4, p.runner);
    put(0, 0.62, -1.1, 2.5, 0.4, 0.95, p.sofa);
    put(0, 0.86, -1.46, 2.5, 0.6, 0.22, p.sofa);
    put(-1.19, 0.8, -1.1, 0.24, 0.5, 0.95, p.sofa);
    put(1.19, 0.8, -1.1, 0.24, 0.5, 0.95, p.sofa);
    put(-0.6, 0.89, -1.1, 0.6, 0.14, 0.6, p.linen);
    put(0.6, 0.89, -1.1, 0.6, 0.14, 0.6, p.linen);
    put(0, 0.56, -0.1, 1.2, 0.07, 0.65, p.woodDark);
    put(0.22, 0.61, -0.1, 0.5, 0.03, 0.35, p.green);
    for (const sgn of [-1, 1]) {
      put(sgn * 1.55, 0.62, 0.75, 0.9, 0.4, 0.9, p.accent);
      put(sgn * 1.55, 0.85, 1.1, 0.9, 0.5, 0.2, p.accent);
    }
    put(0, 0.66, 1.9, 1.9, 0.5, 0.42, p.wood);
    put(0, 1.45, 1.9, 1.6, 0.9, 0.06, "#12161a");
    put(-1.5, 1.15, -1.7, 0.05, 1.5, 0.05, "#3a3632");
    put(-1.5, 1.95, -1.7, 0.42, 0.28, 0.42, p.linen);
  }

  if (v.benchInHall && narrow > 1.6) {
    if (along === "z") bx(out, 0.4, 0.1, 1.3, cxh + Math.sign(1) * (narrow - 0.5), 0.5, czh, p.wood);
    else bx(out, 1.3, 0.1, 0.4, cxh, 0.5, czh + (narrow - 0.5), p.wood);
  }
  // ceiling lights along the hall
  const panels = 3;
  for (let i = 0; i < panels; i++) {
    const t = i / (panels - 1);
    const panel = new THREE.PlaneGeometry(0.9, 0.5);
    panel.rotateX(Math.PI / 2);
    if (along === "x") panel.translate(h.x0 + 1.2 + t * (hw * 2 - 2.4), FLOOR_H - 0.16, czh);
    else panel.translate(cxh, FLOOR_H - 0.16, h.z0 + 1.2 + t * (hd * 2 - 2.4));
    emis.push(panel);
  }
}

// One finished apartment built from a plan: the hall's walls, each room's
// walls and furniture, and a ceiling light in every room.
export function buildApartment(plan: Plan, index: number, lowPower: boolean): THREE.Group {
  // level 1's living room is the premium proof: real materials, shadows,
  // curtains and detailed furniture. ?premium=0 renders the old room for a
  // side by side comparison.
  const premiumOff =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("premium") === "0";
  const premiumRooms = premiumOff ? [] : plan.rooms.filter((r) => r.kind === "living");
  const premium = premiumRooms[0] ?? null;
  const group = new THREE.Group();
  const solid: GeoBag = [];
  const emis: GeoBag = [];
  const screens: GeoBag = [];
  const mirrors: MirrorSpec[] = [];
  const p = paletteFor(index);
  const v = variantFor(index);

  bx(solid, PLATE, 0.07, PLATE, 0, 0.4, 0, p.plate);

  hallWalls(solid, plan, p.wall);
  for (const room of plan.rooms) if (!premiumRooms.includes(room)) roomWalls(solid, room, p.wallWarm);

  for (const room of plan.rooms) {
    if (premiumRooms.includes(room)) continue;
    const r = room.rect;
    const hw = (r.x1 - r.x0) / 2;
    const hd = (r.z1 - r.z0) / 2;
    const kit = KITS[room.kind];

    const face = faceSide(room);
    const kitSolid: GeoBag = [];
    const kitEmis: GeoBag = [];
    const kitScreens: GeoBag = [];
    const kitMirrors: MirrorSpec[] = [];
    const rot = rotationFor(face);
    const doorDir: Record<string, { x: number; z: number }> = {
      front: { x: 0, z: 1 },
      back: { x: 0, z: -1 },
      left: { x: -1, z: 0 },
      right: { x: 1, z: 0 },
    };
    const d = doorDir[room.door];
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const doorLocal = { x: d.x * cos - d.z * sin, z: d.x * sin + d.z * cos };
    // A quarter-turned room's kit is authored against the face wall, which runs
    // the other way, so the two halves must swap: without it the kit was built
    // 0.65 m wider than the room each side and its furniture came out through
    // the walls (the bathroom basin landed beyond the door wall, which is why
    // the vanity stop aimed at a bare wall). Only the bath is swapped so the
    // kitchen and bedroom frames that already pass are left untouched.
    const turned = face === "left" || face === "right";
    const swap = turned && room.kind === "bath";
    kit({
      out: kitSolid,
      emis: kitEmis,
      screens: kitScreens,
      mirrors: kitMirrors,
      p,
      v,
      hw: swap ? hd : hw,
      hd: swap ? hw : hd,
      doorLocal,
    });

    const m = new THREE.Matrix4()
      .makeTranslation((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2)
      .multiply(new THREE.Matrix4().makeRotationY(rot));

    for (const g of kitSolid) g.applyMatrix4(m);
    for (const g of kitEmis) g.applyMatrix4(m);
    for (const g of kitScreens) g.applyMatrix4(m);
    for (const spec of kitMirrors) {
      spec.geo.applyMatrix4(m);
      spec.pos.applyMatrix4(m);
      spec.normal.transformDirection(m);
      mirrors.push(spec);
    }
    solid.push(...kitSolid);
    emis.push(...kitEmis);
    screens.push(...kitScreens);

    // ceiling light in the room
    const panel = new THREE.PlaneGeometry(Math.min(1.1, hw * 1.2), Math.min(0.55, hd * 1.2));
    panel.rotateX(Math.PI / 2);
    panel.translate((r.x0 + r.x1) / 2, FLOOR_H - 0.16, (r.z0 + r.z1) / 2);
    emis.push(panel);
  }

  hallFurniture(solid, emis, plan, p, v);

  for (const room of premiumRooms) group.add(buildPremiumLiving(room, p.wall, index === 0, lowPower));

  // skirting along every interior wall, so no wall reads as a bare panel
  const skirt = (x0: number, z0: number, x1: number, z1: number) => {
    if (Math.abs(z1 - z0) < 0.001 && !onPlateEdge(z0)) {
      bx(solid, Math.abs(x1 - x0), 0.14, 0.06, (x0 + x1) / 2, 0.47, z0, "#efe9dd");
    } else if (Math.abs(x1 - x0) < 0.001 && !onPlateEdge(x0)) {
      bx(solid, 0.06, 0.14, Math.abs(z1 - z0), x0, 0.47, (z0 + z1) / 2, "#efe9dd");
    }
  };
  const h = plan.hall;
  skirt(h.x0, h.z0, h.x1, h.z0);
  skirt(h.x0, h.z1, h.x1, h.z1);
  skirt(h.x0, h.z0, h.x0, h.z1);
  skirt(h.x1, h.z0, h.x1, h.z1);
  for (const room of plan.rooms) {
    const r = room.rect;
    skirt(r.x0, r.z0, r.x1, r.z0);
    skirt(r.x0, r.z1, r.x1, r.z1);
    skirt(r.x0, r.z0, r.x0, r.z1);
    skirt(r.x1, r.z0, r.x1, r.z1);
  }

  const body = new THREE.Mesh(
    mergeGeometries(solid),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.5,
      emissive: new THREE.Color("#4a3c2c"),
      // 0.9 was lifting every interior surface to near-white and flattening the
      // fittings into the walls; a third of that keeps the warm cast and lets
      // the joinery, the tub and the worktop hold an edge
      emissiveIntensity: 0.32,
    })
  );
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  const glow = new THREE.Mesh(
    mergeGeometries(emis),
    new THREE.MeshStandardMaterial({
      color: "#ffe8c8",
      emissive: new THREE.Color("#ffd6a2"),
      emissiveIntensity: lowPower ? 0.55 : 0.8,
      side: THREE.DoubleSide,
      roughness: 0.5,
    })
  );
  glow.castShadow = false;
  group.add(glow);

  if (screens.length) {
    const screenMesh = new THREE.Mesh(
      mergeGeometries(screens),
      new THREE.MeshStandardMaterial({
        color: "#0e141a",
        emissive: new THREE.Color("#2b4a5e"),
        emissiveIntensity: 0.5,
        roughness: 0.32,
        metalness: 0.25,
        side: THREE.DoubleSide,
      })
    );
    screenMesh.castShadow = false;
    group.add(screenMesh);
  }

  if (mirrors.length) {
    // one mesh per mirror, sharing one reflective material: the capture is
    // taken per level, so every mirror on the level shows the same room
    const mat = mirrorMaterial();
    group.userData.mirrors = mirrors.map((spec) => {
      const mesh = new THREE.Mesh(spec.geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      return { mesh, pos: spec.pos.clone(), normal: spec.normal.clone() };
    });
  }

  return group;
}
