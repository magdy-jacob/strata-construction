// A premium living room: the proof-of-quality build. Unlike the standard
// apartment (one merged mesh with vertex colours) this room is built from real
// material groups with texture maps, casts and receives soft shadows, has an
// environment-lit glass window, folded sheer curtains, and furniture assembled
// from many parts rather than boxes.

import * as THREE from "three";
import { faceSide, type Room, type Side } from "./plans";
import { blobShadow, fabricMaps, plasterMaps, rugMaps, woodMaps } from "./textures";
import { assets, type TexSet } from "./assets";

const FLOOR_H = 3.2;
const WALL_H = FLOOR_H - 0.5;
const WALL_T = 0.16;
const PLATE = 12.6;

// software GL (headless checks, old machines) cannot afford a transmission
// pass, so the glass falls back to plain transparency there
const SOFTWARE_GL = (() => {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") as WebGL2RenderingContext | null;
    const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
    return /swiftshader|software|llvmpipe|basic render/i.test(name);
  } catch {
    return false;
  }
})();

const dirOf = (s: Side): [number, number] =>
  s === "front" ? [0, 1] : s === "back" ? [0, -1] : s === "left" ? [-1, 0] : [1, 0];

type Box = { w: number; h: number; d: number; x: number; y: number; z: number };

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function boxMesh(b: Box, mat: THREE.Material, cast = true) {
  const g = new THREE.BoxGeometry(b.w, b.h, b.d);
  g.translate(b.x, b.y, b.z);
  return mesh(g, mat, cast, true);
}

// a box with softly rounded edges, so furniture does not read as a crate
function roundedBox(w: number, h: number, d: number, r: number, mat: THREE.Material) {
  const seg = 3;
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  const half = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const cxp = Math.max(-half.x, Math.min(half.x, v.x));
    const cyp = Math.max(-half.y, Math.min(half.y, v.y));
    const czp = Math.max(-half.z, Math.min(half.z, v.z));
    const dx = v.x - cxp;
    const dy = v.y - cyp;
    const dz = v.z - czp;
    const len = Math.hypot(dx, dy, dz);
    if (len > 0.0001) {
      const k = r / len;
      v.set(cxp + dx * k, cyp + dy * k, czp + dz * k);
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return mesh(g, mat, true, true);
}

// a curtain: a plane with real folds, falling from a rail
function curtain(width: number, height: number, mat: THREE.Material) {
  const g = new THREE.PlaneGeometry(width, height, 44, 6);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = (x / width + 0.5) * Math.PI * 2 * 4.5;
    const fall = 1 - Math.abs(y) / (height / 2);
    const fold = Math.sin(t) * 0.055 * (0.55 + fall * 0.75);
    const sway = Math.sin(t * 0.5 + 1.2) * 0.02;
    pos.setZ(i, fold + sway);
    pos.setX(i, x + Math.sin(t * 0.5) * 0.012);
  }
  g.computeVertexNormals();
  return mesh(g, mat, false, false);
}

export function buildPremiumLiving(room: Room, wallColor: string) {
  const g = new THREE.Group();
  const r = room.rect;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  const face = faceSide(room);
  const unitY = 0.42;

  // ---------------------------------------------------------------- materials
  // real texture sets when they are loaded, procedural maps otherwise
  const a = assets();
  const use = (
    loaded: TexSet | undefined,
    fallback: { map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture }
  ) => ({
    map: loaded?.map ?? fallback.map,
    normalMap: loaded?.normalMap ?? fallback.normalMap,
    roughnessMap: loaded?.roughnessMap ?? fallback.roughnessMap,
  });

  const plaster = use(a?.wall, plasterMaps(wallColor));
  const wallMat = new THREE.MeshStandardMaterial({
    ...plaster,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.35,
  });
  const wood = use(a?.floor, woodMaps("#8d6039", "#5a3b22"));
  const floorMat = new THREE.MeshStandardMaterial({ ...wood, color: new THREE.Color("#caa06a"), roughness: 0.78, metalness: 0, envMapIntensity: 0.7 });
  // planks run along the longer axis of the room and read about 0.5 m wide
  const plank = 0.5;
  const alongLong = w >= d;
  const rep = (t: THREE.Texture | null) => {
    if (!t) return;
    if (alongLong) t.repeat.set(w / plank, d / (plank * 2.2));
    else t.repeat.set(w / (plank * 2.2), d / plank);
    t.rotation = alongLong ? 0 : Math.PI / 2;
  };
  rep(floorMat.map);
  rep(floorMat.normalMap);
  rep(floorMat.roughnessMap);

  const woodDark = use(a?.oak, woodMaps("#6b4626", "#3f2716"));
  const cabinetMat = new THREE.MeshStandardMaterial({ ...woodDark, roughness: 0.5, metalness: 0.05 });
  const fabric = use(a?.linen, fabricMaps("#7d7873"));
  const sofaMat = new THREE.MeshStandardMaterial({ ...fabric, roughness: 0.98, metalness: 0 });
  const cushionMat = new THREE.MeshStandardMaterial({ ...use(a?.linen, fabricMaps("#9c958b")), roughness: 0.98, metalness: 0 });
  const rug = use(a?.jersey, rugMaps("#b6a184"));
  const rugMat = new THREE.MeshStandardMaterial({ ...rug, roughness: 1, metalness: 0 });
  rugMat.map?.repeat.set(2, 1.6);
  rugMat.normalMap?.repeat.set(2, 1.6);
  const metalMat = new THREE.MeshStandardMaterial({ color: "#2b2b2e", roughness: 0.34, metalness: 0.92 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: "#07090b",
    roughness: 0.12,
    metalness: 0.35,
    envMapIntensity: 1.4,
  });

  // ------------------------------------------------------------------- floor
  const floor = mesh(new THREE.PlaneGeometry(w, d), floorMat, false, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0.44, cz);
  g.add(floor);

  const ceiling = mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ color: "#efe9df", roughness: 1 }),
    false,
    true
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, FLOOR_H - 0.06, cz);
  g.add(ceiling);

  // ------------------------------------------------------------------- walls
  const edges: Side[] = [];
  if (Math.abs(r.x0 + PLATE / 2) < 0.01) edges.push("left");
  if (Math.abs(r.x1 - PLATE / 2) < 0.01) edges.push("right");
  if (Math.abs(r.z0 + PLATE / 2) < 0.01) edges.push("back");
  if (Math.abs(r.z1 - PLATE / 2) < 0.01) edges.push("front");
  const windowSide: Side = edges.find((s) => s !== face) ?? (face === "back" ? "front" : "back");

  const wallAt = (side: Side, from: number, to: number, y0: number, y1: number) => {
    const [dx, dz] = dirOf(side);
    const horizontal = side === "front" || side === "back";
    const len = to - from;
    const mid = (from + to) / 2;
    const h = y1 - y0;
    const y = (y0 + y1) / 2;
    const b: Box = horizontal
      ? { w: len, h, d: WALL_T, x: mid, y, z: dz > 0 ? r.z1 + WALL_T / 2 : r.z0 - WALL_T / 2 }
      : { w: WALL_T, h, d: len, x: dx > 0 ? r.x1 + WALL_T / 2 : r.x0 - WALL_T / 2, y, z: mid };
    g.add(boxMesh(b, wallMat));
  };

  const sillY = 0.42;
  const headY = 0.42 + 2.35;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#cfd9dc",
    roughness: 0.06,
    metalness: 0,
    transmission: SOFTWARE_GL ? 0 : 0.92,
    thickness: 0.02,
    ior: 1.5,
    transparent: true,
    opacity: SOFTWARE_GL ? 0.2 : 1,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  });

  for (const side of ["front", "back", "left", "right"] as Side[]) {
    const horizontal = side === "front" || side === "back";
    const a = horizontal ? r.x0 : r.z0;
    const b = horizontal ? r.x1 : r.z1;
    if (side === room.door) {
      const gap = 1.15;
      const m = (a + b) / 2;
      wallAt(side, a, m - gap / 2, sillY, sillY + WALL_H);
      wallAt(side, m + gap / 2, b, sillY, sillY + WALL_H);
      wallAt(side, m - gap / 2, m + gap / 2, sillY + 2.25, sillY + WALL_H);
      continue;
    }
    if (side === windowSide) {
      const m = (a + b) / 2;
      wallAt(side, a, b, sillY, sillY + 0.5);
      wallAt(side, a, b, headY, sillY + WALL_H);
      const [dx, dz] = dirOf(side);
      for (const t of [0, 0.5, 1]) {
        const pos = Math.max(a + 0.035, Math.min(b - 0.035, a + (b - a) * t));
        g.add(
          boxMesh(
            horizontal
              ? { w: 0.07, h: headY - (sillY + 0.5), d: 0.12, x: pos, y: (sillY + 0.5 + headY) / 2, z: dz > 0 ? r.z1 : r.z0 }
              : { w: 0.12, h: headY - (sillY + 0.5), d: 0.07, x: dx > 0 ? r.x1 : r.x0, y: (sillY + 0.5 + headY) / 2, z: pos },
            metalMat
          )
        );
      }
      const gw = b - a;
      const gh = headY - (sillY + 0.5);
      const glass = mesh(new THREE.PlaneGeometry(gw, gh), glassMat, false, false);
      if (horizontal) {
        glass.position.set(m, (sillY + 0.5 + headY) / 2, dz > 0 ? r.z1 - 0.02 : r.z0 + 0.02);
      } else {
        glass.rotation.y = Math.PI / 2;
        glass.position.set(dx > 0 ? r.x1 - 0.02 : r.x0 + 0.02, (sillY + 0.5 + headY) / 2, m);
      }
      g.add(glass);
      continue;
    }
    wallAt(side, a, b, sillY, sillY + WALL_H);
  }

  const skirtMat = new THREE.MeshStandardMaterial({ color: "#efe9dd", roughness: 0.7 });
  g.add(boxMesh({ w: w - 0.1, h: 0.12, d: 0.04, x: cx, y: 0.5, z: r.z0 + 0.02 }, skirtMat, false));
  g.add(boxMesh({ w: w - 0.1, h: 0.12, d: 0.04, x: cx, y: 0.5, z: r.z1 - 0.02 }, skirtMat, false));
  g.add(boxMesh({ w: 0.04, h: 0.12, d: d - 0.1, x: r.x0 + 0.02, y: 0.5, z: cz }, skirtMat, false));
  g.add(boxMesh({ w: 0.04, h: 0.12, d: d - 0.1, x: r.x1 - 0.02, y: 0.5, z: cz }, skirtMat, false));

  // -------------------------------------------------------------- media wall
  // the face side is the wall the furniture backs onto; `back` sits on it and
  // (fx, fz) points from there into the room
  const [fwx, fwz] = dirOf(face);
  const back = { x: cx + fwx * (w / 2 - 0.16), z: cz + fwz * (d / 2 - 0.16) };
  const fx = -fwx;
  const fz = -fwz;
  const alongX = fwx !== 0;
  const wallLen = alongX ? d : w;
  const unitW = Math.min(3.4, wallLen - 0.6);

  // warm mid-brown timber on the slat wall, so the light catches the edges
  const slatMat = new THREE.MeshStandardMaterial({
    ...woodMaps("#b98a55", "#8a6238"),
    color: new THREE.Color("#e0bd90"),
    roughness: 0.58,
    metalness: 0.02,
    envMapIntensity: 1.15,
  });
  const slats = Math.max(8, Math.floor(unitW / 0.09));
  for (let i = 0; i < slats; i++) {
    const t = (i / (slats - 1) - 0.5) * unitW;
    g.add(
      boxMesh(
        alongX
          ? { w: 0.05, h: 2.3, d: 0.06, x: back.x + fx * 0.02, y: unitY + 1.35, z: back.z + t }
          : { w: 0.06, h: 2.3, d: 0.05, x: back.x + t, y: unitY + 1.35, z: back.z + fz * 0.02 },
        slatMat
      )
    );
  }
  g.add(
    boxMesh(
      alongX
        ? { w: 0.45, h: 0.5, d: unitW, x: back.x + fx * 0.28, y: unitY + 0.25, z: back.z }
        : { w: unitW, h: 0.5, d: 0.45, x: back.x, y: unitY + 0.25, z: back.z + fz * 0.28 },
      cabinetMat
    )
  );
  const tvW = Math.min(1.75, unitW - 0.5);
  const tvH = tvW * 0.56;
  g.add(
    boxMesh(
      alongX
        ? { w: 0.06, h: tvH + 0.06, d: tvW + 0.06, x: back.x + fx * 0.1, y: unitY + 1.28, z: back.z }
        : { w: tvW + 0.06, h: tvH + 0.06, d: 0.06, x: back.x, y: unitY + 1.28, z: back.z + fz * 0.1 },
      metalMat
    )
  );
  g.add(
    boxMesh(
      alongX
        ? { w: 0.02, h: tvH, d: tvW, x: back.x + fx * 0.13, y: unitY + 1.28, z: back.z }
        : { w: tvW, h: tvH, d: 0.02, x: back.x, y: unitY + 1.28, z: back.z + fz * 0.13 },
      screenMat,
      false
    )
  );

  // -------------------------------------------------------------------- sofa
  // like the reference: the sofa runs along one side wall, parallel to the
  // room's length, facing the media wall across the room
  const sideV: [number, number] = [-fz, fx];
  const sideSign = 1;
  const sofaLen = Math.min(2.6, (alongX ? d : w) - 1.6);
  const sofaDepth = 0.95;
  const inset = 0.42 + sofaDepth / 2;
  const across = (alongX ? w : d) / 2 - inset;
  const sofaX = back.x + fx * 1.35 + sideV[0] * sideSign * across;
  const sofaZ = back.z + fz * 1.35 + sideV[1] * sideSign * across;
  const seatY = unitY + 0.42;
  const put = (b: Box, mat: THREE.Material) => g.add(boxMesh(b, mat));

  const base = roundedBox(alongX ? sofaDepth : sofaLen, 0.3, alongX ? sofaLen : sofaDepth, 0.07, sofaMat);
  base.position.set(sofaX, seatY - 0.16, sofaZ);
  g.add(base);
  const backRest = roundedBox(alongX ? 0.3 : sofaLen, 0.64, alongX ? sofaLen : 0.3, 0.08, sofaMat);
  backRest.position.set(sofaX + sideV[0] * sideSign * 0.34, seatY + 0.3, sofaZ + sideV[1] * sideSign * 0.34);
  g.add(backRest);
  for (const sgn of [-1, 1]) {
    put(
      alongX
        ? { w: sofaDepth, h: 0.42, d: 0.2, x: sofaX, y: seatY + 0.2, z: sofaZ + sgn * (sofaLen / 2 - 0.1) }
        : { w: 0.2, h: 0.42, d: sofaDepth, x: sofaX + sgn * (sofaLen / 2 - 0.1), y: seatY + 0.2, z: sofaZ },
      sofaMat
    );
  }
  for (const sgn of [-1, 1]) {
    const c = roundedBox(
      alongX ? 0.86 : sofaLen / 2 - 0.14,
      0.16,
      alongX ? sofaLen / 2 - 0.14 : 0.86,
      0.06,
      cushionMat
    );
    c.position.set(
      alongX ? sofaX - fx * 0.02 : sofaX + sgn * (sofaLen / 4 - 0.02),
      seatY + 0.04,
      alongX ? sofaZ + sgn * (sofaLen / 4 - 0.02) : sofaZ - fz * 0.02
    );
    g.add(c);
  }
  for (const sgn of [-1, 1]) {
    const c = roundedBox(
      alongX ? 0.2 : sofaLen / 2 - 0.18,
      0.46,
      alongX ? sofaLen / 2 - 0.18 : 0.2,
      0.07,
      cushionMat
    );
    c.position.set(
      alongX ? sofaX + sideV[0] * sideSign * 0.22 : sofaX + sgn * (sofaLen / 4 - 0.02),
      seatY + 0.32,
      alongX ? sofaZ + sgn * (sofaLen / 4 - 0.02) : sofaZ + sideV[1] * sideSign * 0.22
    );
    g.add(c);
  }
  const legMat = new THREE.MeshStandardMaterial({ color: "#5b3d26", roughness: 0.45, metalness: 0.05 });
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.018, 0.18, 10), legMat);
      leg.position.set(
        alongX ? sofaX + a * 0.34 : sofaX + a * (sofaLen / 2 - 0.2),
        unitY + 0.09,
        alongX ? sofaZ + b * (sofaLen / 2 - 0.2) : sofaZ + b * 0.34
      );
      leg.castShadow = true;
      g.add(leg);
    }
  }
  const throwMat = new THREE.MeshStandardMaterial({ ...fabricMaps("#cfc3ae"), roughness: 0.98, side: THREE.DoubleSide });
  const throwEnd = roundedBox(alongX ? 0.34 : 0.5, 0.5, alongX ? 0.5 : 0.34, 0.04, throwMat);
  throwEnd.position.set(
    alongX ? sofaX - sideV[0] * 0.1 : sofaX + (sofaLen / 2 - 0.25),
    seatY + 0.32,
    alongX ? sofaZ + (sofaLen / 2 - 0.25) : sofaZ - sideV[1] * 0.1
  );
  g.add(throwEnd);

  // -------------------------------------------------------------------- rug
  const rugMesh = mesh(new THREE.PlaneGeometry(3.6, 2.6), rugMat, false, true);
  rugMesh.rotation.x = -Math.PI / 2;
  rugMesh.rotation.z = alongX ? 0 : Math.PI / 2;
  rugMesh.position.set(sofaX - sideV[0] * sideSign * 1.05, 0.452, sofaZ - sideV[1] * sideSign * 1.05);
  g.add(rugMesh);

  // ---------------------------------------------------------- coffee table
  const tableX = sofaX - sideV[0] * sideSign * 1.0;
  const tableZ = sofaZ - sideV[1] * sideSign * 1.0;
  g.add(
    boxMesh(
      alongX
        ? { w: 0.8, h: 0.1, d: 1.3, x: tableX, y: unitY + 0.42, z: tableZ }
        : { w: 1.3, h: 0.1, d: 0.8, x: tableX, y: unitY + 0.42, z: tableZ },
      cabinetMat
    )
  );
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      g.add(
        boxMesh(
          alongX
            ? { w: 0.06, h: 0.38, d: 0.06, x: tableX + a * 0.3, y: unitY + 0.19, z: tableZ + b * 0.55 }
            : { w: 0.06, h: 0.38, d: 0.06, x: tableX + a * 0.55, y: unitY + 0.19, z: tableZ + b * 0.3 },
          metalMat
        )
      );
    }
  }
  g.add(
    boxMesh(
      alongX
        ? { w: 0.34, h: 0.03, d: 0.34, x: tableX, y: unitY + 0.49, z: tableZ + 0.2 }
        : { w: 0.34, h: 0.03, d: 0.34, x: tableX + 0.2, y: unitY + 0.49, z: tableZ },
      metalMat
    )
  );
  const candle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.09, 16),
    new THREE.MeshStandardMaterial({
      color: "#f3e6cf",
      emissive: new THREE.Color("#ffb974"),
      emissiveIntensity: 0.7,
      roughness: 0.6,
    })
  );
  candle.position.set(alongX ? tableX : tableX + 0.2, unitY + 0.55, alongX ? tableZ + 0.2 : tableZ);
  g.add(candle);
  g.add(
    boxMesh(
      alongX
        ? { w: 0.26, h: 0.035, d: 0.2, x: tableX, y: unitY + 0.5, z: tableZ - 0.25 }
        : { w: 0.2, h: 0.035, d: 0.26, x: tableX - 0.25, y: unitY + 0.5, z: tableZ },
      new THREE.MeshStandardMaterial({ color: "#d9cbb4", roughness: 0.85 })
    )
  );
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.06, 0.11, 18),
    new THREE.MeshStandardMaterial({ color: "#c9bfae", roughness: 0.75 })
  );
  pot.position.set(
    alongX ? tableX + 0.02 : tableX + 0.2,
    unitY + 0.53,
    alongX ? tableZ + 0.2 : tableZ + 0.02
  );
  g.add(pot);

  // ------------------------------------------------------------------ plant
  const leafMat = new THREE.MeshStandardMaterial({ color: "#3f6b3a", roughness: 0.72, side: THREE.DoubleSide });
  const plantX = windowSide === "left" ? r.x0 + 0.62 : windowSide === "right" ? r.x1 - 0.62 : cx;
  const plantZ = windowSide === "back" ? r.z0 + 0.72 : windowSide === "front" ? r.z1 - 0.72 : cz;
  const potBig = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.19, 0.42, 24),
    new THREE.MeshStandardMaterial({ color: "#6d6155", roughness: 0.8 })
  );
  potBig.position.set(plantX, unitY + 0.21, plantZ);
  potBig.castShadow = true;
  g.add(potBig);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.4;
    const h = 0.55 + (((i * 37) % 100) / 100) * 0.85;
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.34), leafMat);
    leaf.position.set(plantX + Math.cos(a) * 0.16, unitY + 0.42 + h, plantZ + Math.sin(a) * 0.16);
    leaf.rotation.set(0.5 + (((i * 13) % 30) / 100), a, 0.3);
    leaf.castShadow = true;
    g.add(leaf);
  }

  // --------------------------------------------------------------------- art
  const artWallX = face === "left" ? r.x0 : face === "right" ? r.x1 : r.x0;
  const frameMat = new THREE.MeshStandardMaterial({ color: "#241f1b", roughness: 0.5 });
  const canvasMat = new THREE.MeshStandardMaterial({ color: "#cfc7b6", roughness: 0.9 });
  const art = new THREE.Group();
  art.add(boxMesh({ w: 0.05, h: 0.72, d: 0.98, x: 0, y: 0, z: 0 }, frameMat));
  art.add(boxMesh({ w: 0.02, h: 0.64, d: 0.9, x: 0.03, y: 0, z: 0 }, canvasMat, false));
  art.position.set(artWallX + (artWallX < cx ? 0.1 : -0.1), unitY + 1.95, cz + (face === "left" || face === "right" ? d * 0.22 : 0));
  g.add(art);

  // --------------------------------------------------------------- curtains
  const sheer = new THREE.MeshPhysicalMaterial({
    color: "#efe7da",
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    transmission: SOFTWARE_GL ? 0 : 0.25,
    thickness: 0.05,
    depthWrite: false,
  });
  const railY = sillY + 0.5 + 2.3;
  const horiz = windowSide === "front" || windowSide === "back";
  const span = horiz ? w : d;
  const cw = span * 0.32;
  const ch = railY - unitY - 0.04;
  for (const s of [-1, 1]) {
    const c = curtain(cw, ch, sheer);
    if (horiz) {
      c.position.set(cx + s * (span / 2 - cw / 2 - 0.05), unitY + ch / 2 + 0.02, windowSide === "front" ? r.z1 - 0.12 : r.z0 + 0.12);
    } else {
      c.rotation.y = Math.PI / 2;
      c.position.set(windowSide === "right" ? r.x1 - 0.12 : r.x0 + 0.12, unitY + ch / 2 + 0.02, cz + s * (span / 2 - cw / 2 - 0.05));
    }
    g.add(c);
  }
  g.add(
    boxMesh(
      horiz
        ? { w: span - 0.1, h: 0.04, d: 0.04, x: cx, y: railY, z: windowSide === "front" ? r.z1 - 0.12 : r.z0 + 0.12 }
        : { w: 0.04, h: 0.04, d: span - 0.1, x: windowSide === "right" ? r.x1 - 0.12 : r.x0 + 0.12, y: railY, z: cz },
      metalMat,
      false
    )
  );

  // -------------------------------------------------------- contact shadows
  const blob = blobShadow();
  const contact = (x: number, z: number, sx: number, sz: number, y = 0.452) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.85 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    g.add(m);
  };
  contact(sofaX, sofaZ, sofaLen + 0.9, 2.1);
  contact(tableX, tableZ, 1.9, 1.5, 0.455);
  contact(plantX, plantZ, 1.0, 1.0);

  // ---------------------------------------------------------------- lighting
  const [wx, wz] = dirOf(windowSide);
  const sun = new THREE.DirectionalLight("#ffb968", 6.5);
  sun.position.set(cx + wx * 8 - (horiz ? 2.4 : 0), unitY + 2.6, cz + wz * 8 - (horiz ? 0 : 2.4));
  sun.target.position.set(cx, unitY + 1.2, cz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SOFTWARE_GL ? 512 : 1024, SOFTWARE_GL ? 512 : 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 24;
  sun.shadow.camera.left = -7;
  sun.shadow.camera.right = 7;
  sun.shadow.camera.top = 7;
  sun.shadow.camera.bottom = -7;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  g.add(sun);
  g.add(sun.target);

  const spotA = new THREE.SpotLight("#ffdcb0", 26, 8, 0.8, 0.6, 1.4);
  spotA.position.set(cx - (alongX ? 0 : 0.6), FLOOR_H - 0.16, cz - (alongX ? 0.6 : 0));
  spotA.target.position.set(cx - fx * 1.6, unitY + 1.6, cz - fz * 1.6);
  g.add(spotA);
  g.add(spotA.target);
  const spotB = new THREE.SpotLight("#ffdcb0", 18, 8, 0.85, 0.65, 1.5);
  spotB.position.set(cx + (alongX ? 0 : 0.7), FLOOR_H - 0.16, cz + (alongX ? 0.7 : 0));
  spotB.target.position.set(cx + fx * 1.2, unitY + 1.1, cz + fz * 1.2);
  g.add(spotB);
  g.add(spotB.target);

  g.add(new THREE.HemisphereLight("#dbe8ff", "#6b5340", 0.55));

  return g;
}
