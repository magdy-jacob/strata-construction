import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const FLOOR_H = 3.2;
const WALL_H = FLOOR_H - 0.5;
const WALL_Y = WALL_H / 2 + 0.42;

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

// one panel per palette, so every floor has its own tones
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
};

const PALETTES: Palette[] = [
  {
    wall: "#cfc6b6",
    wallWarm: "#c3b7a4",
    plate: "#8a6f52",
    sofa: "#5f6b6b",
    accent: "#b06a4a",
    wood: "#8a6a45",
    woodDark: "#6f5236",
    linen: "#e6ded0",
    stone: "#c9c3b6",
    fronts: "#dfd7c8",
    islandWood: "#8a6a45",
    art: ["#2f2c29", "#d9cdb8", "#c8b8a0"],
    runner: "#8d7f6d",
    green: "#3d5a3a",
  },
  {
    wall: "#c8bfae",
    wallWarm: "#bcae9a",
    plate: "#7f6647",
    sofa: "#5c6470",
    accent: "#a35c48",
    wood: "#7d5f3f",
    woodDark: "#5f4529",
    linen: "#e9e2d4",
    stone: "#cfc8ba",
    fronts: "#d8d0c0",
    islandWood: "#7f6242",
    art: ["#26282c", "#cfc3ae", "#b9a893"],
    runner: "#7a6f60",
    green: "#35502f",
  },
  {
    wall: "#d3c9b8",
    wallWarm: "#c8bca6",
    plate: "#93785a",
    sofa: "#6b6157",
    accent: "#8d6a4a",
    wood: "#96794f",
    woodDark: "#6b5233",
    linen: "#efe7d9",
    stone: "#c2bbae",
    fronts: "#e4dccb",
    islandWood: "#96764e",
    art: ["#33302b", "#e0d4bf", "#c9b9a1"],
    runner: "#8a7c6a",
    green: "#40573a",
  },
  {
    wall: "#c1b8a6",
    wallWarm: "#b6a894",
    plate: "#75604a",
    sofa: "#4f5b57",
    accent: "#a8563f",
    wood: "#7a5c3d",
    woodDark: "#5b4229",
    linen: "#e2dacb",
    stone: "#d3ccbe",
    fronts: "#cfc7b7",
    islandWood: "#6f5236",
    art: ["#242629", "#cabdA8", "#b0a08b"],
    runner: "#6f6455",
    green: "#2f4a2b",
  },
];

function paletteFor(index: number) {
  return PALETTES[index % PALETTES.length];
}

// per-floor furniture choices, so no two levels are furnished the same way
function variantFor(index: number) {
  const n = index;
  return {
    frontRoom: (["dining", "study", "lounge", "library"] as const)[n % 4],
    secondArmchair: n % 4 === 1,
    floorLamp: n % 2 === 1,
    plant: n % 3 !== 1,
    bookshelf: n % 3 === 1,
    cornerSofa: n % 5 === 0,
    benchInHall: n % 2 === 0,
    mirrorInHall: n % 3 !== 0,
    kingBed: n % 2 === 0,
    dresser: n % 3 === 2,
    rugInBedroom: n % 2 === 1,
    threeStools: n % 2 === 0,
    tallHood: n % 3 === 0,
    artCount: 2 + (n % 2),
    sinkRight: n % 2 === 0,
  };
}

/* ------------------------------- rooms ---------------------------------- */

function living(out: GeoBag, emis: GeoBag, screens: GeoBag, p: Palette, v: ReturnType<typeof variantFor>) {
  const cx = -3.2;
  const cz = -1.9;
  // sofa against the window side, facing the media wall
  bx(out, 2.6, 0.4, 0.95, cx, 0.62, cz, p.sofa);
  bx(out, 2.6, 0.6, 0.22, cx, 0.86, cz + 0.38, p.sofa);
  bx(out, 0.24, 0.5, 0.95, cx - 1.3, 0.8, cz, p.sofa);
  bx(out, 0.24, 0.5, 0.95, cx + 1.3, 0.8, cz, p.sofa);
  bx(out, 0.6, 0.14, 0.6, cx - 0.55, 0.89, cz, p.linen);
  bx(out, 0.6, 0.14, 0.6, cx + 0.55, 0.89, cz, p.linen);
  if (v.cornerSofa) {
    bx(out, 0.95, 0.4, 1.6, cx - 1.7, 0.62, cz + 1.1, p.sofa);
    bx(out, 0.6, 0.14, 0.6, cx - 1.7, 0.89, cz + 1.4, p.linen);
  }
  bx(out, 1.15, 0.06, 0.65, cx, 0.56, cz - 1.0, p.woodDark);
  bx(out, 2.6, 0.02, 1.6, cx, 0.45, cz - 0.2, p.accent);
  // media wall
  bx(out, 0.22, 1.9, 2.2, -6.1, 1.35, -2.0, p.wood);
  bx(out, 0.1, 1.5, 2.4, -6.05, 1.9, -2.0, "#12161a");
  const tv = new THREE.PlaneGeometry(2.2, 1.25);
  tv.rotateY(Math.PI / 2);
  tv.translate(-5.98, 1.9, -2.0);
  screens.push(tv);
  bx(out, 0.3, 0.42, 1.9, -5.95, 0.62, -2.0, p.woodDark);
  if (v.secondArmchair) {
    bx(out, 0.9, 0.4, 0.9, -3.2, 0.62, -3.6, p.accent);
    bx(out, 0.9, 0.5, 0.2, -3.2, 0.85, -3.95, p.accent);
  }
  if (v.bookshelf) {
    bx(out, 0.4, 1.9, 2.2, -1.95, 1.4, -4.6, p.wood);
    for (let s = 0; s < 4; s++) {
      bx(out, 0.36, 0.04, 2.0, -1.95, 0.6 + s * 0.44, -4.6, p.woodDark);
    }
  }
  if (v.plant) {
    bx(out, 0.42, 0.4, 0.42, -5.6, 0.6, -0.1, "#6d6155");
    bx(out, 0.5, 0.5, 0.5, -5.6, 1.0, -0.1, p.green);
    bx(out, 0.34, 0.42, 0.34, -5.6, 1.42, -0.1, p.green);
  }
  if (v.floorLamp) {
    bx(out, 0.05, 1.5, 0.05, -5.7, 1.15, -3.4, "#3a3632");
    bx(out, 0.42, 0.28, 0.42, -5.7, 1.95, -3.4, p.linen);
    const shade = new THREE.PlaneGeometry(0.4, 0.26);
    shade.rotateX(Math.PI / 2);
    shade.translate(-5.7, 1.82, -3.4);
    emis.push(shade);
  }
  // art over the sofa
  bx(out, 0.05, 1.1, 1.6, -1.92, 1.95, -1.9, p.art[0]);
  bx(out, 0.04, 0.95, 1.45, -1.95, 1.95, -1.9, p.art[1]);
}

function bedroom(out: GeoBag, p: Palette, v: ReturnType<typeof variantFor>) {
  const cx = -3.6;
  const cz = -4.9;
  const bedW = v.kingBed ? 1.9 : 1.6;
  bx(out, bedW, 0.3, 1.95, cx, 0.54, cz, p.woodDark);
  bx(out, bedW - 0.1, 0.18, 1.88, cx, 0.77, cz, p.linen);
  bx(out, bedW - 0.08, 0.12, 1.1, cx, 0.87, cz + 0.35, p.accent);
  bx(out, bedW + 0.1, 0.85, 0.1, cx, 0.82, cz - 1.05, p.wood);
  bx(out, 0.52, 0.14, 0.3, cx - 0.34, 0.92, cz - 0.7, p.stone);
  bx(out, 0.52, 0.14, 0.3, cx + 0.34, 0.92, cz - 0.7, p.stone);
  bx(out, 0.44, 0.46, 0.4, cx - 1.08, 0.62, cz - 0.95, p.wood);
  bx(out, 0.44, 0.46, 0.4, cx + 1.08, 0.62, cz - 0.95, p.wood);
  // wardrobe on the outer wall
  bx(out, 1.2, 2.0, 0.55, -5.5, 1.4, -4.4, p.wood);
  bx(out, 0.03, 1.9, 0.5, -5.5, 1.4, -4.11, p.woodDark);
  if (v.dresser) {
    bx(out, 0.5, 0.8, 1.4, -6.0, 0.82, -2.6, p.wood);
    bx(out, 0.52, 0.05, 1.44, -6.0, 1.24, -2.6, p.stone);
  }
  if (v.rugInBedroom) {
    bx(out, 2.4, 0.02, 1.5, -3.9, 0.45, -4.3, p.runner);
  }
  // art above the headboard
  bx(out, 1.3, 0.8, 0.05, -3.6, 2.0, -6.08, p.art[0]);
  bx(out, 1.15, 0.66, 0.04, -3.6, 2.0, -6.05, p.art[2]);
  if (v.artCount > 2) {
    bx(out, 0.05, 0.9, 1.1, -6.02, 1.95, -4.9, p.art[0]);
    bx(out, 0.04, 0.74, 0.95, -5.99, 1.95, -4.9, p.art[1]);
  }
}

function kitchen(out: GeoBag, emis: GeoBag, p: Palette, v: ReturnType<typeof variantFor>) {
  // run along the back wall
  bx(out, 2.9, 0.82, 0.66, 3.95, 0.81, -5.86, p.stone);
  bx(out, 3.0, 0.06, 0.74, 3.95, 1.25, -5.84, p.stone);
  for (const dx of [-0.95, -0.32, 0.32, 0.95]) {
    bx(out, 0.02, 0.74, 0.03, 3.95 + dx, 0.8, -5.52, "#8f887c");
  }
  bx(out, 2.9, 0.02, 0.03, 3.95, 1.02, -5.52, "#8f887c");
  // splashback and uppers
  bx(out, 2.9, 0.6, 0.04, 3.95, 1.58, -6.14, p.fronts);
  bx(out, 2.9, 0.62, 0.36, 3.95, 2.14, -6.02, p.wood);
  for (const dx of [-0.95, 0, 0.95]) {
    bx(out, 0.02, 0.58, 0.03, 3.95 + dx, 2.14, -5.83, p.woodDark);
  }
  // hob
  bx(out, 0.62, 0.02, 0.5, 3.95, 1.29, -5.84, "#1b1e22");
  // sink and tap, offset by floor
  const sx = 3.95 + (v.sinkRight ? 0.85 : -0.85);
  bx(out, 0.5, 0.03, 0.4, sx, 1.27, -5.84, "#b9bdc2");
  bx(out, 0.05, 0.28, 0.05, sx, 1.42, -6.05, "#b9bdc2");
  bx(out, 0.16, 0.04, 0.05, sx, 1.56, -5.99, "#b9bdc2");
  // fridge
  bx(out, 0.72, 1.9, 0.72, 5.6, 1.35, -5.8, "#9aa0a8");
  // island with fronts and a worktop overhang
  bx(out, 1.7, 0.84, 0.9, 3.6, 0.82, -3.1, p.islandWood);
  bx(out, 1.84, 0.06, 1.02, 3.6, 1.27, -3.1, p.stone);
  for (const dx of [-0.56, 0, 0.56]) {
    bx(out, 0.02, 0.76, 0.03, 3.6 + dx, 0.8, -2.63, p.woodDark);
  }
  // hood over the island
  const hoodY = v.tallHood ? 2.34 : 2.24;
  bx(out, 0.86, 0.16, 0.62, 3.6, hoodY, -3.1, "#8d9298");
  bx(out, 0.34, v.tallHood ? 0.66 : 0.46, 0.34, 3.6, hoodY + 0.4, -3.1, "#8d9298");
  const hoodLamp = new THREE.PlaneGeometry(0.5, 0.3);
  hoodLamp.rotateX(Math.PI / 2);
  hoodLamp.translate(3.6, hoodY - 0.1, -3.1);
  emis.push(hoodLamp);
  // stools pulled up to the island
  const stoolX = v.threeStools ? [-0.56, 0, 0.56] : [-0.42, 0.42];
  for (const dx of stoolX) {
    bx(out, 0.36, 0.06, 0.36, 3.6 + dx, 0.86, -2.28, p.accent);
    bx(out, 0.07, 0.42, 0.07, 3.6 + dx, 0.62, -2.28, p.woodDark);
    bx(out, 0.3, 0.05, 0.3, 3.6 + dx, 0.66, -2.28, p.woodDark);
  }
}

function hall(out: GeoBag, p: Palette, v: ReturnType<typeof variantFor>) {
  bx(out, 2.0, 0.02, 3.0, 0, 0.45, 2.6, p.runner);
  bx(out, 1.5, 0.08, 0.4, 0, 0.78, 4.4, p.wood);
  bx(out, 0.1, 0.76, 0.1, -0.6, 0.42, 4.4, p.woodDark);
  bx(out, 0.1, 0.76, 0.1, 0.6, 0.42, 4.4, p.woodDark);
  bx(out, 0.06, 0.06, 1.6, 1.72, 1.9, 3.4, "#2f2c29");
  if (v.benchInHall) {
    bx(out, 1.3, 0.1, 0.4, -1.2, 0.5, 5.4, p.wood);
    bx(out, 0.08, 0.4, 0.36, -1.75, 0.3, 5.4, p.woodDark);
    bx(out, 0.08, 0.4, 0.36, -0.65, 0.3, 5.4, p.woodDark);
  }
  if (v.mirrorInHall) {
    bx(out, 0.05, 1.1, 0.8, -1.72, 1.7, 4.4, "#2f2c29");
    bx(out, 0.03, 0.96, 0.66, -1.69, 1.7, 4.4, "#9fb0b8");
  }
}

// the fourth quadrant: furnished differently on each floor
function frontRoom(
  out: GeoBag,
  emis: GeoBag,
  screens: GeoBag,
  p: Palette,
  v: ReturnType<typeof variantFor>
) {
  const cx = 4.0;
  const cz = 3.4;
  if (v.frontRoom === "dining") {
    bx(out, 1.7, 0.07, 1.0, cx, 0.76, cz, p.wood);
    for (const dx of [-0.7, 0.7]) {
      for (const dz of [-0.38, 0.38]) {
        bx(out, 0.08, 0.74, 0.08, cx + dx, 0.4, cz + dz, p.woodDark);
      }
    }
    for (const [dx, dz] of [[0, -0.8], [0, 0.8], [-1.1, 0], [1.1, 0]]) {
      bx(out, 0.44, 0.06, 0.44, cx + dx, 0.45, cz + dz, p.accent);
      bx(out, 0.44, 0.44, 0.06, cx + dx, 0.68, cz + dz + Math.sign(dz) * 0.19, p.accent);
      bx(out, 0.06, 0.44, 0.44, cx + dx + Math.sign(dx) * 0.19, 0.68, cz + dz, p.accent);
    }
    bx(out, 0.3, 0.4, 0.3, cx, 0.98, cz, p.green);
  }
  if (v.frontRoom === "study") {
    bx(out, 1.8, 0.06, 0.7, cx, 0.76, 5.5, p.wood);
    bx(out, 0.1, 0.72, 0.6, cx - 0.8, 0.38, 5.5, p.woodDark);
    bx(out, 0.1, 0.72, 0.6, cx + 0.8, 0.38, 5.5, p.woodDark);
    bx(out, 0.5, 0.07, 0.5, cx, 0.46, 4.8, p.accent);
    bx(out, 0.5, 0.5, 0.07, cx, 0.7, 4.58, p.accent);
    bx(out, 0.5, 0.36, 0.05, cx, 0.98, 5.72, "#1b1e22");
    const screen = new THREE.PlaneGeometry(0.44, 0.3);
    screen.translate(cx, 0.98, 5.68);
    screens.push(screen);
    bx(out, 0.4, 1.9, 1.6, 6.0, 1.4, 3.2, p.wood);
    for (let s = 0; s < 4; s++) bx(out, 0.36, 0.04, 1.5, 6.0, 0.6 + s * 0.44, 3.2, p.woodDark);
  }
  if (v.frontRoom === "lounge") {
    bx(out, 0.9, 0.4, 0.9, cx - 0.7, 0.62, cz + 0.6, p.accent);
    bx(out, 0.9, 0.5, 0.2, cx - 0.7, 0.85, cz + 0.25, p.accent);
    bx(out, 0.9, 0.4, 0.9, cx + 0.7, 0.62, cz + 0.6, p.accent);
    bx(out, 0.9, 0.5, 0.2, cx + 0.7, 0.85, cz + 0.25, p.accent);
    bx(out, 0.6, 0.06, 0.6, cx, 0.56, cz + 1.3, p.wood);
    bx(out, 2.4, 0.02, 2.0, cx, 0.45, cz + 0.8, p.runner);
    bx(out, 0.4, 0.4, 0.4, 6.0, 0.6, cz + 1.9, "#6d6155");
    bx(out, 0.46, 0.5, 0.46, 6.0, 1.02, cz + 1.9, p.green);
  }
  if (v.frontRoom === "library") {
    bx(out, 0.4, 2.0, 3.2, 6.0, 1.4, cz, p.wood);
    for (let s = 0; s < 5; s++) bx(out, 0.36, 0.04, 3.1, 6.0, 0.5 + s * 0.4, cz, p.woodDark);
    for (let s = 0; s < 5; s++) {
      for (let b = 0; b < 6; b++) {
        bx(out, 0.3, 0.26, 0.16, 6.0, 0.66 + s * 0.4, cz - 1.4 + b * 0.5, s % 2 ? p.art[1] : p.art[2]);
      }
    }
    bx(out, 0.9, 0.4, 0.9, cx - 0.3, 0.62, cz, p.accent);
    bx(out, 0.9, 0.5, 0.2, cx - 0.75, 0.85, cz, p.accent);
    bx(out, 1.2, 0.02, 1.2, cx - 0.3, 0.45, cz, p.runner);
  }
  // wall art, always two pieces so the quadrant never reads as a spare room
  bx(out, 0.05, 0.95, 1.3, 6.08, 1.95, 2.0, p.art[0]);
  bx(out, 0.04, 0.8, 1.15, 6.05, 1.95, 2.0, p.art[1]);
}

/* ------------------------------ assembly -------------------------------- */

// A finished apartment: hall, living room, bedroom, kitchen and a fourth room
// that changes use from floor to floor. Every level is fitted to the same
// standard, and the palette and furniture change from one level to the next.
export function buildApartment(index: number, lowPower: boolean): THREE.Group {
  const group = new THREE.Group();
  const solid: GeoBag = [];
  const emis: GeoBag = [];
  const screens: GeoBag = [];
  const p = paletteFor(index);
  const v = variantFor(index);

  bx(solid, 12.6, 0.07, 12.6, 0, 0.4, 0, p.plate);

  // hall walls, with a doorway into each rear room
  for (const sx of [-1, 1]) {
    bx(solid, 0.18, WALL_H, 4.0, sx * 1.8, WALL_Y, 4.2, p.wall);
    bx(solid, 0.18, WALL_H, 2.2, sx * 1.8, WALL_Y, -2.0, p.wall);
    bx(solid, 0.18, WALL_H, 1.0, sx * 1.8, WALL_Y, -5.6, p.wall);
  }
  // back wall with the exit doorway at its centre
  for (const sx of [-1, 1]) {
    bx(solid, 4.2, WALL_H, 0.18, sx * 3.4, WALL_Y, -6.2, p.wall);
  }
  // partition between the living room and the bedroom
  bx(solid, 2.5, WALL_H, 0.18, -4.85, WALL_Y, -3.6, p.wallWarm);
  // partition between the kitchen and the front room
  bx(solid, 2.5, WALL_H, 0.18, 4.85, WALL_Y, 0.6, p.wallWarm);

  // skirting so no wall reads as a bare panel
  bx(solid, 2.5, 0.14, 0.07, -4.85, 0.47, -3.48, "#efe9dd");
  bx(solid, 2.5, 0.14, 0.07, 4.85, 0.47, 0.72, "#efe9dd");
  for (const sx of [-1, 1]) {
    bx(solid, 0.07, 0.14, 3.9, sx * 1.88, 0.47, 4.2, "#efe9dd");
    bx(solid, 0.07, 0.14, 2.1, sx * 1.88, 0.47, -2.0, "#efe9dd");
    bx(solid, 0.07, 0.14, 0.9, sx * 1.88, 0.47, -5.6, "#efe9dd");
  }
  // hall artwork and a picture in the rear corridor
  bx(solid, 1.35, 0.95, 0.05, -4.6, 1.95, -3.49, p.art[0]);
  bx(solid, 1.2, 0.8, 0.04, -4.6, 1.95, -3.46, p.art[1]);
  bx(solid, 1.15, 0.75, 0.05, -3.6, 1.95, -6.09, p.art[0]);
  bx(solid, 1.0, 0.6, 0.04, -3.6, 1.95, -6.06, p.art[2]);

  living(solid, emis, screens, p, v);
  bedroom(solid, p, v);
  kitchen(solid, emis, p, v);
  hall(solid, p, v);
  frontRoom(solid, emis, screens, p, v);

  // ceiling lights, one per room plus the hall
  const panels: Array<[number, number]> = [
    [0, 3.2],
    [-3.2, -2.0],
    [-3.6, -4.9],
    [4.0, -3.4],
    [4.0, 3.4],
  ];
  for (const [x, z] of panels) {
    const panel = new THREE.PlaneGeometry(1.1, 0.55);
    panel.rotateX(Math.PI / 2);
    panel.translate(x, FLOOR_H - 0.16, z);
    emis.push(panel);
  }

  const body = new THREE.Mesh(
    mergeGeometries(solid),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.5,
      emissive: new THREE.Color("#4a3c2c"),
      emissiveIntensity: 0.9,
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
      emissiveIntensity: lowPower ? 1.3 : 1.7,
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

  return group;
}
