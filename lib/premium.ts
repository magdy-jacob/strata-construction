// The premium living room: one fixed layout, built to match the reference
// photograph. Real texture sets and an HDRI (Poly Haven, CC0), soft shadows,
// contact shadows, folded sheer curtains, glass with roughness, and furniture
// built from many parts.
//
// The room has its own dimensions rather than following a plan room, because
// the whole building now repeats this one apartment.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { faceSide, type Room } from "./plans";
import { blobShadow, fabricMaps, leafTexture, plasterMaps, rugMaps, woodMaps } from "./textures";
import { assets, type TexSet } from "./assets";

const ROOM_H = 3.2;
const WALL_H = 2.7;
const WALL_T = 0.16;

// the fixed room, in metres
export const PREMIUM_ROOM = { w: 6.6, d: 5.6 };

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

type Box = { w: number; h: number; d: number; x: number; y: number; z: number };

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// The room is built from about a hundred and twenty separate meshes, which is
// what a room of this detail needs while it is being authored. Twenty of them
// in one scene is two thousand draw calls a frame, and that is what made the
// site slow. Merging by material keeps the look and drops the cost: the room
// becomes one mesh per material, about fifteen, instead of one per part.
function mergeByMaterial(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const groups = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean }>();
  const parts: THREE.Mesh[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    parts.push(m);
  });
  for (const m of parts) {
    const mat = m.material as THREE.Material;
    const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const geo = m.geometry.clone().applyMatrix4(rel);
    // one attribute set per merge: any extra channel would make mergeGeometries
    // refuse the batch, and none of these parts use one
    for (const name of Object.keys(geo.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") geo.deleteAttribute(name);
    }
    const entry = groups.get(mat) ?? { geos: [], cast: false, receive: false };
    entry.geos.push(geo);
    entry.cast = entry.cast || m.castShadow;
    entry.receive = entry.receive || m.receiveShadow;
    groups.set(mat, entry);
  }
  for (const m of parts) m.removeFromParent();
  for (const [mat, entry] of groups) {
    const merged = entry.geos.length === 1 ? entry.geos[0] : mergeGeometries(entry.geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = entry.cast;
    mesh.receiveShadow = entry.receive;
    g.add(mesh);
  }
}

function boxMesh(b: Box, mat: THREE.Material, cast = true) {
  const g = new THREE.BoxGeometry(b.w, b.h, b.d);
  g.translate(b.x, b.y, b.z);
  return mesh(g, mat, cast, true);
}

// a box with softly rounded edges, so furniture does not read as a crate
function roundedBox(w: number, h: number, d: number, r: number, mat: THREE.Material) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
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

const rotationFor = (room: Room) => {
  const f = faceSide(room);
  return f === "back" ? 0 : f === "front" ? Math.PI : f === "left" ? Math.PI / 2 : -Math.PI / 2;
};

// the camera the reference was shot from: at the near end of the room, a little
// left of centre, looking down the room at the media wall
export function premiumCamera(room: Room): { pos: [number, number, number]; look: [number, number, number] } {
  const rot = rotationFor(room);
  const cx = (room.rect.x0 + room.rect.x1) / 2;
  const cz = (room.rect.z0 + room.rect.z1) / 2;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const toWorld = (x: number, y: number, z: number): [number, number, number] => [
    cx + x * cos + z * sin,
    y,
    cz - x * sin + z * cos,
  ];
  return {
    // the frame he looked at was standing on the rug and looking down at it:
    // the bottom half was carpet. The eye comes up to 1.72 and the aim to 1.42,
    // and the camera steps back off the rug towards the doorway, so the room
    // reads instead of the floor.
    pos: toWorld(-0.95, 1.8, (room.rect.z1 - room.rect.z0) / 2 - 0.15),
    look: toWorld(0.55, 1.8, -(room.rect.z1 - room.rect.z0) / 2 + 1.3),
  };
}

export function buildPremiumLiving(room: Room, wallColor: string, detailed = true, light = false) {
  const g = new THREE.Group();
  const W = room.rect.x1 - room.rect.x0;
  const D = room.rect.z1 - room.rect.z0;
  const hx = W / 2;
  const hz = D / 2;
  const cx = (room.rect.x0 + room.rect.x1) / 2;
  const cz = (room.rect.z0 + room.rect.z1) / 2;
  const floorY = 0.44;
  // the room is placed over the plan's living room, keeping the plan's facing
  const rot = rotationFor(room);
  g.position.set(cx, 0, cz);
  g.rotation.y = rot;

  // ---------------------------------------------------------------- materials
  const a = assets();
  const use = (
    loaded: TexSet | undefined,
    fallback: { map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture }
  ) => ({
    map: loaded?.map ?? fallback.map,
    normalMap: loaded?.normalMap ?? fallback.normalMap,
    roughnessMap: loaded?.roughnessMap ?? fallback.roughnessMap,
  });

  const wallMat = new THREE.MeshStandardMaterial({
    ...use(a?.wall, plasterMaps(wallColor)),
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.4,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    ...use(a?.floor, woodMaps("#b98a5c", "#7a5233")),
    color: new THREE.Color("#c9a173"),
    roughness: 0.8,
    metalness: 0,
    envMapIntensity: 0.6,
  });
  // planks about 0.5 m wide, running the length of the room
  for (const t of [floorMat.map, floorMat.normalMap, floorMat.roughnessMap]) {
    if (!t) continue;
    t.repeat.set(W / (0.5 * 2.2), D / 0.5);
    t.rotation = Math.PI / 2;
  }

  const timberMat = new THREE.MeshStandardMaterial({
    ...use(a?.oak, woodMaps("#a97a48", "#7a5330")),
    color: new THREE.Color("#c19568"),
    roughness: 0.6,
    metalness: 0.02,
    envMapIntensity: 1.0,
  });
  const sofaMat = new THREE.MeshStandardMaterial({
    ...use(a?.linen, fabricMaps("#8e8a84")),
    color: new THREE.Color("#cfcac2"),
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.9,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    ...use(a?.linen, fabricMaps("#a09a90")),
    color: new THREE.Color("#cfc9bf"),
    roughness: 0.98,
    metalness: 0,
  });
  const rugMat = new THREE.MeshStandardMaterial({
    ...use(a?.wool, rugMaps("#c2ac8c")),
    color: new THREE.Color("#d8c3a2"),
    roughness: 1,
    metalness: 0,
    normalScale: new THREE.Vector2(1.6, 1.6),
  });
  for (const t of [rugMat.map, rugMat.normalMap, rugMat.roughnessMap]) {
    if (t) t.repeat.set(3.2, 2.6);
  }
  const metalMat = new THREE.MeshStandardMaterial({ color: "#2b2b2e", roughness: 0.34, metalness: 0.9 });
  const screenMat = new THREE.MeshStandardMaterial({
    color: "#07090b",
    roughness: 0.38,
    metalness: 0.15,
    envMapIntensity: 0.45,
  });

  // ------------------------------------------------------------------- floor
  const floor = mesh(new THREE.PlaneGeometry(W, D), floorMat, false, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, floorY, 0);
  g.add(floor);

  const ceiling = mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: "#f2ece2", roughness: 1 }),
    false,
    true
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, ROOM_H - 0.06, 0);
  g.add(ceiling);

  // ------------------------------------------------------------------- walls
  // the far wall (z = -hz) is the glazed end, with the media panel in front of
  // it; the near wall (z = +hz) carries the doorway the camera looks through
  const sill = floorY + 0.16;
  const head = floorY + 2.45;

  const wallBox = (b: Box, mat: THREE.Material = wallMat, cast = true) => g.add(boxMesh(b, mat, cast));

  // far wall: sill below the glazing and a header above it
  wallBox({ w: W, h: 0.34, d: WALL_T, x: 0, y: floorY + 0.17, z: -hz - WALL_T / 2 });
  wallBox({ w: W, h: ROOM_H - head, d: WALL_T, x: 0, y: (head + ROOM_H) / 2 - 0.06, z: -hz - WALL_T / 2 });
  // side walls
  wallBox({ w: WALL_T, h: WALL_H, d: D, x: -hx - WALL_T / 2, y: floorY + WALL_H / 2, z: 0 });
  wallBox({ w: WALL_T, h: WALL_H, d: D, x: hx + WALL_T / 2, y: floorY + WALL_H / 2, z: 0 });
  // near wall with a doorway gap in the middle
  const gap = 1.5;
  wallBox({ w: hx - gap / 2, h: WALL_H, d: WALL_T, x: -(gap / 2 + (hx - gap / 2) / 2), y: floorY + WALL_H / 2, z: hz + WALL_T / 2 });
  wallBox({ w: hx - gap / 2, h: WALL_H, d: WALL_T, x: gap / 2 + (hx - gap / 2) / 2, y: floorY + WALL_H / 2, z: hz + WALL_T / 2 });
  wallBox({ w: gap, h: ROOM_H - head, d: WALL_T, x: 0, y: (head + ROOM_H) / 2 - 0.06, z: hz + WALL_T / 2 });

  // glazing across the far wall, in three bays
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#d6e2e6",
    roughness: 0.05,
    metalness: 0,
    transmission: SOFTWARE_GL ? 0 : 0.9,
    thickness: 0.02,
    ior: 1.5,
    transparent: true,
    opacity: SOFTWARE_GL ? 0.16 : 1,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  });
  const gh = head - sill;
  const glass = mesh(new THREE.PlaneGeometry(W - 0.1, gh), glassMat, false, false);
  glass.position.set(0, sill + gh / 2, -hz - 0.04);
  g.add(glass);
  for (const t of [-1, -0.33, 0.33, 1]) {
    wallBox({ w: 0.07, h: gh, d: 0.1, x: t * (W / 2 - 0.06), y: sill + gh / 2, z: -hz - 0.02 }, metalMat);
  }

  // skirting
  const skirtMat = new THREE.MeshStandardMaterial({ color: "#f0eadf", roughness: 0.7 });
  wallBox({ w: W - 0.1, h: 0.12, d: 0.04, x: 0, y: floorY + 0.06, z: -hz + 0.03 }, skirtMat);
  wallBox({ w: 0.04, h: 0.12, d: D - 0.1, x: -hx + 0.03, y: floorY + 0.06, z: 0 }, skirtMat);
  wallBox({ w: 0.04, h: 0.12, d: D - 0.1, x: hx - 0.03, y: floorY + 0.06, z: 0 }, skirtMat);

  // -------------------------------------------------------------- media wall
  const panelW = 3.0;
  const panelZ = -hz + 0.14;
  const panelH = 2.2;
  // a light backing board, then vertical timber slats over it
  wallBox({ w: panelW, h: panelH, d: 0.06, x: 0, y: floorY + panelH / 2, z: panelZ - 0.04 },
    new THREE.MeshStandardMaterial({ color: "#efe4d4", roughness: 0.9 }));
  const slatN = Math.floor(panelW / 0.1);
  for (let i = 0; i < slatN; i++) {
    const x = (i / (slatN - 1) - 0.5) * panelW;
    wallBox({ w: 0.055, h: panelH, d: 0.07, x, y: floorY + panelH / 2, z: panelZ }, timberMat);
  }
  // credenza below the screen
  g.add(boxMesh({ w: panelW - 0.2, h: 0.46, d: 0.42, x: 0, y: floorY + 0.23, z: panelZ + 0.24 }, timberMat));
  // the screen
  const tvW = 1.62;
  const tvH = tvW * 0.55;
  wallBox({ w: tvW + 0.05, h: tvH + 0.05, d: 0.05, x: 0, y: floorY + 1.62, z: panelZ + 0.05 }, metalMat);
  wallBox({ w: tvW, h: tvH, d: 0.02, x: 0, y: floorY + 1.62, z: panelZ + 0.09 }, screenMat, false);

  // -------------------------------------------------------------------- sofa
  // along the right-hand wall, running the length of the room, facing in
  const sofaLen = 2.9;
  const sofaDepth = 1.0;
  const sofaX = hx - 0.42 - sofaDepth / 2;
  const sofaZ = -0.5;
  const seatY = floorY + 0.42;

  const base = roundedBox(sofaDepth, 0.32, sofaLen, 0.08, sofaMat);
  base.position.set(sofaX, seatY - 0.16, sofaZ);
  g.add(base);
  const backRest = roundedBox(0.3, 0.66, sofaLen, 0.09, sofaMat);
  backRest.position.set(sofaX + sofaDepth / 2 - 0.15, seatY + 0.33, sofaZ);
  g.add(backRest);
  for (const s of [-1, 1]) {
    const arm = roundedBox(sofaDepth, 0.44, 0.22, 0.08, sofaMat);
    arm.position.set(sofaX, seatY + 0.22, sofaZ + s * (sofaLen / 2 - 0.11));
    g.add(arm);
  }
  for (const s of [-1, 1]) {
    const seat = roundedBox(sofaDepth - 0.28, 0.17, sofaLen / 2 - 0.16, 0.07, cushionMat);
    seat.position.set(sofaX - 0.1, seatY + 0.05, sofaZ + s * (sofaLen / 4 - 0.02));
    g.add(seat);
  }
  for (const s of [-1, 1]) {
    const back = roundedBox(0.22, 0.5, sofaLen / 2 - 0.2, 0.08, cushionMat);
    back.position.set(sofaX + sofaDepth / 2 - 0.3, seatY + 0.36, sofaZ + s * (sofaLen / 4 - 0.02));
    back.rotation.z = 0.08;
    g.add(back);
  }
  const legMat = new THREE.MeshStandardMaterial({ color: "#6a482c", roughness: 0.45, metalness: 0.05 });
  for (const a1 of [-1, 1]) {
    for (const b1 of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.18, 10), legMat);
      leg.position.set(sofaX + a1 * 0.36, floorY + 0.09, sofaZ + b1 * (sofaLen / 2 - 0.22));
      leg.castShadow = true;
      g.add(leg);
    }
  }
  // a throw over the near arm
  const throwMat = new THREE.MeshStandardMaterial({
    ...fabricMaps("#d8cbb4"),
    color: new THREE.Color("#e6dcc8"),
    roughness: 0.98,
    side: THREE.DoubleSide,
  });
  const throwEnd = roundedBox(0.42, 0.56, 0.42, 0.05, throwMat);
  throwEnd.position.set(sofaX - 0.02, seatY + 0.34, sofaZ + sofaLen / 2 - 0.28);
  g.add(throwEnd);

  // -------------------------------------------------------------------- rug
  const rugMesh = mesh(new THREE.PlaneGeometry(3.7, 3.3), rugMat, false, true);
  rugMesh.rotation.x = -Math.PI / 2;
  rugMesh.position.set(sofaX - 1.15, floorY + 0.02, sofaZ + 0.35);
  g.add(rugMesh);

  // ---------------------------------------------------------- coffee table
  const tableX = sofaX - 1.45;
  const tableZ = sofaZ + 0.35;
  const tableMat = new THREE.MeshStandardMaterial({
    ...use(a?.floor, woodMaps("#7d6046", "#57412f")),
    color: new THREE.Color("#a97c4e"),
    // a glossy top put a blown white specular on the table right where the
    // camera looks, which read as a light leak rather than a highlight
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.35,
    // the wood's roughness map drops the top back to glossy in patches, which
    // is where the blown white streak on the table came from
    roughnessMap: null,
  });
  for (const t of [tableMat.map, tableMat.normalMap, tableMat.roughnessMap]) {
    if (t) t.repeat.set(0.7, 1.0);
  }
  g.add(boxMesh({ w: 0.9, h: 0.11, d: 1.35, x: tableX, y: floorY + 0.42, z: tableZ }, tableMat));
  for (const a1 of [-1, 1]) {
    for (const b1 of [-1, 1]) {
      g.add(
        boxMesh(
          { w: 0.07, h: 0.36, d: 0.07, x: tableX + a1 * 0.34, y: floorY + 0.18, z: tableZ + b1 * 0.56 },
          metalMat
        )
      );
    }
  }
  // tray, candle, books and a small plant on the table
  g.add(boxMesh({ w: 0.36, h: 0.03, d: 0.36, x: tableX, y: floorY + 0.49, z: tableZ - 0.2 }, metalMat));
  const candle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.1, 16),
    new THREE.MeshStandardMaterial({
      color: "#f6ead6",
      emissive: new THREE.Color("#ffb974"),
      emissiveIntensity: 0.8,
      roughness: 0.6,
    })
  );
  candle.position.set(tableX, floorY + 0.55, tableZ - 0.2);
  g.add(candle);
  g.add(
    boxMesh(
      { w: 0.28, h: 0.04, d: 0.2, x: tableX + 0.02, y: floorY + 0.5, z: tableZ + 0.25 },
      new THREE.MeshStandardMaterial({ color: "#ded1ba", roughness: 0.85 })
    )
  );
  const smallPot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.06, 0.12, 18),
    new THREE.MeshStandardMaterial({ color: "#cfc4b2", roughness: 0.75 })
  );
  smallPot.position.set(tableX + 0.02, floorY + 0.54, tableZ + 0.25);
  g.add(smallPot);

  // a warm pool of light on the table top, painted rather than lit: a small
  // additive card under the candle so the table reads as the lit centre of the
  // room. A real light here would be a twenty-first light on this floor.
  {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, "rgba(255,198,150,0.22)");
      grad.addColorStop(0.45, "rgba(255,182,126,0.10)");
      grad.addColorStop(1, "rgba(255,180,120,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.92),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.2,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(tableX, floorY + 0.478, tableZ);
    g.add(glow);
  }

  // ------------------------------------------------------------------ plant
  // crossed leaf cards with an alpha cutout, fanned out of the pot
  const leafTex = leafTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.75,
    metalness: 0,
  });
  const plantX = -hx + 1.5;
  const plantZ = -hz + 1.05;
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.2, 0.46, 24),
    new THREE.MeshStandardMaterial({ color: "#6f6255", roughness: 0.8 })
  );
  pot.position.set(plantX, floorY + 0.23, plantZ);
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.235, 0.235, 0.04, 20),
    new THREE.MeshStandardMaterial({ color: "#3b2f26", roughness: 1 })
  );
  soil.position.set(plantX, floorY + 0.45, plantZ);
  g.add(soil);
  const leafGeo = new THREE.PlaneGeometry(0.2, 0.46);
  const leafCount = light ? 12 : 34;
  for (let i = 0; i < leafCount; i++) {
    const ang = (i / leafCount) * Math.PI * 2 * 2.2 + (i % 5) * 0.3;
    const lean = 0.35 + ((i * 29) % 100) / 100 * 0.75;
    const len = 0.8 + ((i * 53) % 100) / 100 * 0.7;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(1, len, 1);
    leaf.position.set(
      plantX + Math.cos(ang) * 0.12 * len,
      floorY + 0.46 + len * 0.42,
      plantZ + Math.sin(ang) * 0.12 * len
    );
    leaf.rotation.set(lean, ang, Math.sin(ang * 1.7) * 0.3);
    leaf.castShadow = false;
    g.add(leaf);
  }

  // --------------------------------------------------------------------- art
  const frameMat = new THREE.MeshStandardMaterial({ color: "#221d19", roughness: 0.5 });
  const canvasMat = new THREE.MeshStandardMaterial({ color: "#3f3a31", roughness: 0.95 });
  const art = new THREE.Group();

  art.add(boxMesh({ w: 0.1, h: 1.16, d: 1.46, x: 0, y: 0, z: 0 }, frameMat));
  art.add(boxMesh({ w: 0.03, h: 1.0, d: 1.3, x: -0.06, y: 0, z: 0 }, canvasMat, false));
  art.position.set(hx - 0.28, floorY + 1.72, -1.85);
  g.add(art);

  // sun bars on the right wall: the reference has the light broken into slats
  // by the window screen, so the wall carries a pattern rather than one wash
  const bars = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const x = c.getContext("2d")!;
    x.fillStyle = "#000";
    x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 9; i++) {
      const gx = x.createLinearGradient(i * 28, 0, i * 28 + 16, 0);
      gx.addColorStop(0, "rgba(255,196,128,0)");
      gx.addColorStop(0.45, "rgba(255,214,160,0.85)");
      gx.addColorStop(1, "rgba(255,196,128,0)");
      x.fillStyle = gx;
      x.fillRect(i * 28 + 2, 0, 14, 128);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const sunBars = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.5),
    new THREE.MeshBasicMaterial({ map: bars, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 })
  );
  sunBars.rotation.y = -Math.PI / 2;
  sunBars.position.set(hx - 0.03, floorY + 1.45, -1.5);
  g.add(sunBars);
  // --------------------------------------------------------------- curtains
  const sheer = new THREE.MeshPhysicalMaterial({
    color: "#f4ecdf",
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: SOFTWARE_GL ? 0.22 : 0.3,
    side: THREE.DoubleSide,
    transmission: SOFTWARE_GL ? 0 : 0.25,
    thickness: 0.05,
    depthWrite: false,
  });
  const railY = floorY + 2.5;
  for (const s of [-1, 1]) {
    const c = curtain(W * 0.22, railY - floorY - 0.05, sheer);
    c.position.set(s * (W / 2 - W * 0.11 - 0.06), floorY + (railY - floorY) / 2 + 0.02, -hz + 0.14);
    g.add(c);
  }
  wallBox({ w: W - 0.2, h: 0.04, d: 0.04, x: 0, y: railY, z: -hz + 0.14 }, metalMat, false);

  // -------------------------------------------------------- contact shadows
  const blob = blobShadow();
  const contact = (x: number, z: number, sx: number, sz: number, y = floorY + 0.012) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.8 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    g.add(m);
  };
  if (!light) {
    contact(sofaX, sofaZ, sofaDepth + 0.7, sofaLen + 0.8);
    contact(tableX, tableZ, 1.6, 1.9, floorY + 0.016);
    contact(plantX, plantZ, 1.0, 1.0);
  }

  // the whole room is now geometry: fold it into one mesh per material
  mergeByMaterial(g);

  // ---------------------------------------------------------------- lighting
  // only the room being walked pays for a sun, its shadow map and the local
  // light rig; twenty copies would blow the picture out and the frame rate
  if (!detailed) return g;

  // the sun comes in through the glazed end and rakes across the right wall
  const sun = new THREE.DirectionalLight("#ffc089", 3.8);
  sun.position.set(-hx - 4.5, floorY + 1.55, -hz - 2.5);
  sun.target.position.set(hx - 0.15, floorY + 1.5, hz - 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SOFTWARE_GL ? 512 : 1024, SOFTWARE_GL ? 512 : 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 26;
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  g.add(sun);
  g.add(sun.target);

  // warm ceiling wash: three downlights along the room
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.SpotLight("#ffdcb4", i === 1 ? 20 : 14, 8, 0.85, 0.7, 1.4);
    sp.position.set(0.4, ROOM_H - 0.18, -1.4 + i * 1.5);
    sp.target.position.set(0.4, floorY + 0.2, -1.4 + i * 1.5);
    g.add(sp);
    g.add(sp.target);
  }
  const sofaLight = new THREE.SpotLight("#ffd9ae", 16, 6, 0.9, 0.75, 1.3);
  sofaLight.position.set(sofaX + 0.2, ROOM_H - 0.16, sofaZ);
  sofaLight.target.position.set(sofaX, floorY + 0.5, sofaZ);
  g.add(sofaLight);
  g.add(sofaLight.target);
  g.add(new THREE.HemisphereLight("#e6eefc", "#b08a63", 0.5));
  // the media wall faces away from the sun, so give the slats their own wash or
  // the panel reads as black bars at a glance
  const mediaWash = new THREE.PointLight("#ffdcb6", 3.0, 3.6, 2);
  mediaWash.position.set(0, floorY + 1.95, -hz + 1.1);
  g.add(mediaWash);

  const fill = new THREE.PointLight("#ffe3c4", 3, 9, 2);
  fill.position.set(-0.4, floorY + 2.35, hz - 1.3);
  g.add(fill);

  // bounce: the floor throws warm light up onto the sofa front and the table
  const bounceFloor = new THREE.PointLight("#ffcda2", 1.4, 8, 2);
  bounceFloor.position.set(sofaX - 1.0, floorY + 0.12, sofaZ + 0.5);
  g.add(bounceFloor);

  // bounce: the sunlit floor lifts the right wall so it is not dead cream
  const bounceWall = new THREE.PointLight("#ffd6ad", 0.9, 7, 2);
  bounceWall.position.set(hx - 1.1, floorY + 0.55, sofaZ + 1.4);
  g.add(bounceWall);

  // a soft low fill from the window end so the sofa's front face reads
  const windowFill = new THREE.PointLight("#e8eefc", 1.4, 9, 2);
  windowFill.position.set(-hx + 1.2, floorY + 1.4, hz - 0.9);
  g.add(windowFill);

  return g;
}
