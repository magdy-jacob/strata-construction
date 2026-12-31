import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFromProgress, walkStore, PORTAL_FLOOR } from "./store";
import { buildApartment } from "./apartment";
import { bakeMirror } from "./mirror";
import { planFor, type Plan, type Rect } from "./plans";
import { premiumCamera } from "./premium";

export const FLOORS = 20;
export const FLOOR_H = 3.2;
export const W = 14;
export const D = 14;
const MAST_H = 72;
const CRANE_POS = new THREE.Vector3(-12.5, 0, -10.5);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

type Mat = THREE.Material;

function mat(opts: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(opts);
}

function box(
  w: number,
  h: number,
  d: number,
  m: Mat,
  x = 0,
  y = 0,
  z = 0,
  parent?: THREE.Object3D
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (parent) parent.add(mesh);
  return mesh;
}

/* ---------------------------------- sky ---------------------------------- */

const SUN_DIR = new THREE.Vector3(-0.62, 0.13, -0.77).normalize();

function makeSky() {
  const geo = new THREE.SphereGeometry(520, 48, 32);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSun: { value: SUN_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSun;
      varying vec3 vDir;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);

        vec3 zenith  = vec3(0.055, 0.115, 0.275);
        vec3 mid     = vec3(0.32, 0.36, 0.52);
        vec3 horizon = vec3(1.16, 0.60, 0.33);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.30, h));
        col = mix(col, zenith, smoothstep(0.20, 0.85, h));
        col = mix(col, vec3(1.22, 0.66, 0.38), (1.0 - smoothstep(0.0, 0.26, h)) * 0.45);

        float sd = max(dot(d, normalize(uSun)), 0.0);
        float disc = smoothstep(0.9990, 0.99955, sd);
        float glow = pow(sd, 140.0) * 0.85 + pow(sd, 18.0) * 0.22 + pow(sd, 5.0) * 0.06;
        col += vec3(1.0, 0.82, 0.58) * (disc * 1.7 + glow);

        if (d.y > 0.004) {
          vec2 uv = d.xz / (d.y + 0.16) * 0.85;
          uv += vec2(uTime * 0.0045, uTime * 0.0016);
          float n = fbm(uv * 1.25);
          float n2 = fbm(uv * 2.9 + 7.3);
          float mask = smoothstep(0.50, 0.79, n * 0.78 + n2 * 0.34);
          float band = smoothstep(0.0, 0.30, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));
          vec3 lit = mix(vec3(0.42, 0.34, 0.40), vec3(1.05, 0.74, 0.52), pow(sd, 2.0) * 0.85 + 0.25);
          col = mix(col, lit, mask * band * 0.9);
        }

        col = mix(col, vec3(0.26, 0.19, 0.17), smoothstep(0.02, -0.16, d.y));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, material };
}

/* --------------------------------- street -------------------------------- */

const ROAD_Z = 30;
const ROAD_W = 17;

function makeGround() {
  const group = new THREE.Group();

  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(560, 560),
    mat({ color: "#191a1e", roughness: 0.92, metalness: 0.08 })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  group.add(asphalt);

  // roadway
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(320, ROAD_W),
    mat({ color: "#131418", roughness: 0.72, metalness: 0.18 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, ROAD_Z);
  road.receiveShadow = true;
  group.add(road);

  // lane markings
  const paint = new THREE.MeshStandardMaterial({ color: "#d8d2c4", roughness: 0.7 });
  for (let x = -150; x < 150; x += 8) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.28), paint);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.035, ROAD_Z);
    group.add(dash);
  }
  for (const z of [ROAD_Z - ROAD_W / 2 + 0.9, ROAD_Z + ROAD_W / 2 - 0.9]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(320, 0.16), paint);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.035, z);
    group.add(edge);
  }

  // kerbs + pavements
  const kerbMat = mat({ color: "#8f8b83", roughness: 0.9 });
  for (const z of [ROAD_Z - ROAD_W / 2 - 0.2, ROAD_Z + ROAD_W / 2 + 0.2]) {
    const kerb = box(320, 0.22, 0.4, kerbMat, 0, 0.11, z, group);
    kerb.castShadow = false;
    const walk = box(320, 0.16, 5.5, mat({ color: "#3c3a38", roughness: 0.95 }), 0, 0.08, z + Math.sign(z - ROAD_Z) * 2.9, group);
    walk.castShadow = false;
  }

  // plaza / site apron around the tower
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64),
    mat({ color: "#26241f", roughness: 0.95 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.03;
  apron.receiveShadow = true;
  group.add(apron);

  // garden: shaped beds, a paved path, hedges and four tree species
  const grass = mat({ color: "#43633a", roughness: 1 });
  const grassDark = mat({ color: "#37522e", roughness: 1 });
  const paving = mat({ color: "#8d8779", roughness: 0.92 });
  const hedgeMat = mat({ color: "#3a5730", roughness: 1 });
  const trunkMat = mat({ color: "#4a3527", roughness: 0.95 });

  const roundedBed = (w: number, d: number, r: number) => {
    const s = new THREE.Shape();
    const hw = w / 2;
    const hd = d / 2;
    s.moveTo(-hw + r, -hd);
    s.lineTo(hw - r, -hd);
    s.quadraticCurveTo(hw, -hd, hw, -hd + r);
    s.lineTo(hw, hd - r);
    s.quadraticCurveTo(hw, hd, hw - r, hd);
    s.lineTo(-hw + r, hd);
    s.quadraticCurveTo(-hw, hd, -hw, hd - r);
    s.lineTo(-hw, -hd + r);
    s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    return s;
  };

  const beds: Array<[number, number, number, number, number]> = [
    [-30, -20, 34, 22, 5],
    [28, -20, 30, 20, 4],
    [-44, 10, 24, 16, 4],
    [44, 14, 26, 15, 4],
    [-16, 16, 18, 9, 3],
    [18, 16, 16, 8, 3],
    [-52, -34, 20, 14, 4],
    [54, -32, 18, 12, 4],
  ];
  beds.forEach(([x, z, w, d, r], i) => {
    const geo = new THREE.ShapeGeometry(roundedBed(w, d, r), 8);
    const lawn = new THREE.Mesh(geo, i % 2 ? grassDark : grass);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(x, 0.05, z);
    lawn.receiveShadow = true;
    group.add(lawn);
  });

  // paved path from the street to the tower entrance, and a cross path
  const pathParts: THREE.BufferGeometry[] = [];
  for (let z = 6; z <= 22; z += 4) {
    const g = new THREE.PlaneGeometry(4.2, 3.6);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.055, z);
    pathParts.push(g);
  }
  for (let x = -22; x <= 22; x += 4.4) {
    const g = new THREE.PlaneGeometry(4.0, 3.0);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.055, 14);
    pathParts.push(g);
  }
  const path = new THREE.Mesh(mergeGeometries(pathParts), paving);
  path.receiveShadow = true;
  path.castShadow = false;
  group.add(path);

  // hedges bounding the beds
  const hedges: THREE.BufferGeometry[] = [];
  const hedgeRuns: Array<[number, number, number, number]> = [
    [-30, -31.5, 30, 1.1],
    [-30, -8.5, 30, 1.1],
    [28, -30.5, 26, 1.1],
    [-44, 2.2, 22, 1.1],
    [44, 6.4, 24, 1.1],
    [-52, -40.5, 18, 1.0],
  ];
  hedgeRuns.forEach(([x, z, w, d]) => {
    const g = new THREE.BoxGeometry(w, 1.0, d);
    g.translate(x, 0.5, z);
    hedges.push(g);
  });
  const hedgeMesh = new THREE.Mesh(mergeGeometries(hedges), hedgeMat);
  hedgeMesh.castShadow = false;
  hedgeMesh.receiveShadow = true;
  group.add(hedgeMesh);

  // four tree species so the planting does not repeat
  type Species = "broadleaf" | "pine" | "poplar" | "shrub";
  const leafMats: Record<Species, THREE.Material> = {
    broadleaf: mat({ color: "#3f6338", roughness: 0.9 }),
    pine: mat({ color: "#2a4630", roughness: 0.95 }),
    poplar: mat({ color: "#4a6b39", roughness: 0.9 }),
    shrub: mat({ color: "#35502c", roughness: 1 }),
  };
  const crowns: Record<Species, THREE.BufferGeometry[]> = {
    broadleaf: [], pine: [], poplar: [], shrub: [],
  };
  const trunks: THREE.BufferGeometry[] = [];

  const plant: Array<[number, number, Species, number]> = [
    [-38, -26, "broadleaf", 1.1], [-26, -14, "pine", 1.25], [-16, -26, "broadleaf", 0.95],
    [-6, -30, "poplar", 1.1], [4, -27, "broadleaf", 1.05], [14, -30, "pine", 1.2],
    [24, -26, "broadleaf", 1.0], [36, -24, "shrub", 1.0],
    [24, -14, "poplar", 1.05], [34, -18, "broadleaf", 0.95],
    [-46, 6, "broadleaf", 1.1], [-40, 14, "pine", 1.15], [-52, 12, "poplar", 1.0],
    [40, 10, "broadleaf", 1.05], [48, 16, "pine", 1.2], [56, 12, "broadleaf", 0.95],
    [-22, 16, "poplar", 0.9], [-10, 17, "shrub", 0.9], [12, 17, "broadleaf", 0.85],
    [24, 16, "shrub", 0.95],
    [-56, -36, "broadleaf", 1.15], [-46, -32, "pine", 1.1],
    [50, -34, "broadleaf", 1.05], [58, -30, "poplar", 1.0],
    [-20, 8, "shrub", 0.8], [20, 8, "shrub", 0.8],
  ];

  plant.forEach(([x, z, kind, scale]) => {
    const s = scale;
    if (kind === "broadleaf") {
      const h = 4.2 * s;
      const t = new THREE.CylinderGeometry(0.18 * s, 0.26 * s, h, 6);
      t.translate(x, h / 2, z);
      trunks.push(t);
      for (const [ox, oy, oz, r] of [
        [0, h + 1.1 * s, 0, 1.9 * s],
        [-0.9 * s, h + 0.5 * s, 0.5 * s, 1.3 * s],
        [0.8 * s, h + 0.7 * s, -0.5 * s, 1.35 * s],
      ]) {
        const c = new THREE.SphereGeometry(r, 9, 7);
        c.scale(1, 0.85, 1);
        c.translate(x + ox, oy, z + oz);
        crowns.broadleaf.push(c);
      }
    } else if (kind === "pine") {
      const h = 3.4 * s;
      const t = new THREE.CylinderGeometry(0.16 * s, 0.24 * s, h * 0.5, 6);
      t.translate(x, h * 0.25, z);
      trunks.push(t);
      for (let k = 0; k < 3; k++) {
        const cr = (2.0 - k * 0.5) * s;
        const ch = (2.6 - k * 0.4) * s;
        const c = new THREE.ConeGeometry(cr, ch, 8);
        c.translate(x, h * 0.45 + k * 1.5 * s + ch / 2, z);
        crowns.pine.push(c);
      }
    } else if (kind === "poplar") {
      const h = 5.2 * s;
      const t = new THREE.CylinderGeometry(0.15 * s, 0.22 * s, h, 6);
      t.translate(x, h / 2, z);
      trunks.push(t);
      const c = new THREE.SphereGeometry(1.35 * s, 9, 8);
      c.scale(0.72, 2.1, 0.72);
      c.translate(x, h + 1.5 * s, z);
      crowns.poplar.push(c);
    } else {
      for (const [ox, oz, r] of [[0, 0, 1.15], [0.9, 0.4, 0.8], [-0.7, -0.5, 0.9]]) {
        const c = new THREE.SphereGeometry(r * s, 8, 6);
        c.scale(1.15, 0.72, 1.15);
        c.translate(x + ox * s, r * 0.6 * s, z + oz * s);
        crowns.shrub.push(c);
      }
    }
  });

  const trunkMesh = new THREE.Mesh(mergeGeometries(trunks), trunkMat);
  trunkMesh.castShadow = true;
  group.add(trunkMesh);
  (Object.keys(crowns) as Species[]).forEach((kind) => {
    if (!crowns[kind].length) return;
    const m = new THREE.Mesh(mergeGeometries(crowns[kind]), leafMats[kind]);
    m.castShadow = true;
    group.add(m);
  });

  // street lights
  const pole = mat({ color: "#2b2d33", roughness: 0.6, metalness: 0.6 });
  const lampGlow = new THREE.MeshStandardMaterial({
    color: "#ffd9a8",
    emissive: new THREE.Color("#ffc98a"),
    emissiveIntensity: 1.6,
  });
  for (let x = -120; x <= 120; x += 40) {
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.4, 6), pole);
      p.position.y = 3.7;
      g.add(p);
      const arm = box(1.5, 0.12, 0.12, pole, -side * 0.7, 7.3, 0, g);
      arm.castShadow = false;
      const head = box(0.7, 0.16, 0.34, lampGlow, -side * 1.35, 7.2, 0, g);
      head.castShadow = false;
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(4.6, 22),
        new THREE.MeshBasicMaterial({
          color: "#ffb877",
          transparent: true,
          opacity: 0.17,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(-side * 1.35, 0.04, 0);
      g.add(pool);
      g.position.set(x, 0, ROAD_Z + side * (ROAD_W / 2 + 2.4));
      group.add(g);
    }
  }

  // warm uplights around the tower base, so the planting is not black at dusk
  for (const [lx, lz] of [
    [-9, 11],
    [9, 11],
    [-11, -9],
    [11, -9],
  ] as [number, number][]) {
    const up = new THREE.PointLight("#ffc98a", 1.6, 16, 2);
    up.position.set(lx, 1.2, lz);
    group.add(up);
  }

  return group;
}

/* ---------------------------------- cars --------------------------------- */

type Car = { group: THREE.Group; speed: number; lane: number; offset: number };

let blobTexture: THREE.CanvasTexture | null = null;
function contactShadowTexture() {
  if (blobTexture) return blobTexture;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.62)");
  g.addColorStop(0.45, "rgba(0,0,0,0.34)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  blobTexture = new THREE.CanvasTexture(c);
  return blobTexture;
}

// side silhouette: long bonnet, a low roof set back, a short tail

// pinch an extruded body in plan and section so the flanks have tumblehome and
// the nose and tail draw in, instead of a slab with vertical sides
function taperWidth(geo: THREE.BufferGeometry, fn: (x: number, y: number) => number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, pos.getZ(i) * fn(x, y));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function carBodyGeometry(len: number, width: number, h: number, ride: number) {
  const L = len / 2;
  const s = new THREE.Shape();
  s.moveTo(-L + 0.2, 0);
  s.lineTo(L - 0.24, 0);
  s.quadraticCurveTo(L, 0, L, 0.18);
  s.lineTo(L - 0.02, h * 0.52);
  s.quadraticCurveTo(L - 0.06, h * 0.82, L - 0.55, h * 0.86);
  s.lineTo(L * 0.3, h * 0.97);
  s.lineTo(-L * 0.36, h);
  s.lineTo(-L * 0.66, h * 0.97);
  s.quadraticCurveTo(-L * 0.9, h * 0.95, -L * 0.96, h * 0.78);
  s.lineTo(-L, h * 0.62);
  s.lineTo(-L, 0.2);
  s.quadraticCurveTo(-L, 0, -L + 0.2, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.2, width - 0.3),
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 10,
    steps: 1,
  });
  geo.translate(0, 0, -(width - 0.3) / 2);
  geo.computeVertexNormals();
  taperWidth(geo, (x, y) => {
    const t = Math.min(1, Math.max(0, (y - ride) / h));
    const plan = 1 - 0.045 * Math.pow(Math.abs(x) / L, 3);
    return (1 - 0.19 * t) * plan;
  });
  geo.translate(0, ride, 0);
  return geo;
}

// greenhouse: raked screen, fast rear screen, narrower than the body
function carCabinGeometry(cabinLen: number, width: number, cabinH: number) {
  const F = cabinLen * 0.5;
  const R = -cabinLen * 0.5;
  const s = new THREE.Shape();
  s.moveTo(R + 0.06, 0);
  s.lineTo(F - 0.06, 0);
  s.lineTo(F - cabinLen * 0.3, cabinH);
  s.lineTo(R + cabinLen * 0.2, cabinH);
  s.lineTo(R + 0.06, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.2, width - 0.42),
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 8,
    steps: 1,
  });
  geo.translate(0, 0, -(width - 0.42) / 2);
  geo.computeVertexNormals();
  taperWidth(geo, (x, y) => {
    const t = Math.min(1, Math.max(0, y / cabinH));
    const xr = Math.abs(x) / F;
    return (1 - 0.13 * t) * (1 - 0.07 * xr * xr);
  });
  return geo;
}

function makeCars() {
  const group = new THREE.Group();
  const cars: Car[] = [];
  const paint = ["#d8d5cf", "#22303f", "#8b1f24", "#1d2422", "#3d4450", "#8a6b3c", "#101216", "#5c6470"];
  const tyre = mat({ color: "#0e0e11", roughness: 0.95 });
  const rimMat = mat({ color: "#c6c9ce", roughness: 0.22, metalness: 0.95, envMapIntensity: 1.6 });
  const rimDark = mat({ color: "#25272b", roughness: 0.5, metalness: 0.7 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#101a20",
    roughness: 0.04,
    metalness: 0.4,
    envMapIntensity: 2.4,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
  });
  const trim = mat({ color: "#121417", roughness: 0.45, metalness: 0.5 });
  const chrome = mat({ color: "#b9bcc2", roughness: 0.15, metalness: 1, envMapIntensity: 1.8 });
  const head = new THREE.MeshStandardMaterial({
    color: "#f4f7ff",
    emissive: new THREE.Color("#dce8ff"),
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });
  const tail = new THREE.MeshStandardMaterial({
    color: "#ff2a1f",
    emissive: new THREE.Color("#ff2a1f"),
    emissiveIntensity: 2.6,
    roughness: 0.3,
  });
  const blobMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    toneMapped: false,
  });

  // saloon, SUV, compact - modern proportions: long bonnet, cab set back,
  // short overhangs, big wheels
  const specs = [
    { len: 4.86, width: 1.9, h: 0.66, cabinLen: 2.15, cabinH: 0.46, wheelR: 0.4, ride: 0.3 },
    { len: 4.94, width: 1.99, h: 0.84, cabinLen: 2.45, cabinH: 0.58, wheelR: 0.46, ride: 0.38 },
    { len: 4.24, width: 1.83, h: 0.63, cabinLen: 1.95, cabinH: 0.44, wheelR: 0.38, ride: 0.29 },
  ];

  const wheelFor = (r: number) => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.25, 20), tyre);
    t.rotation.x = Math.PI / 2;
    t.castShadow = true;
    g.add(t);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, 0.26, 22), rimMat);
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    const spokes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const s = new THREE.BoxGeometry(r * 0.95, r * 0.1, 0.27);
      s.rotateZ((i / 5) * Math.PI * 2);
      spokes.push(s);
    }
    const hub = new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.28, 10);
    hub.rotateX(Math.PI / 2);
    spokes.push(hub);
    const spokeMesh = new THREE.Mesh(mergeGeometries(spokes), rimDark);
    g.add(spokeMesh);
    return g;
  };

  for (let i = 0; i < 9; i++) {
    const spec = specs[i % specs.length];
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: paint[i % paint.length],
      roughness: 0.22,
      metalness: 0.85,
      envMapIntensity: 1.5,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    });
    const { len, width, h, cabinLen, cabinH, wheelR, ride } = spec;

    const body = new THREE.Mesh(carBodyGeometry(len, width, h, ride), bodyMat);
    body.castShadow = true;
    g.add(body);

    // character line along the flanks, and a sill in shadow
    const line = new THREE.Mesh(new THREE.BoxGeometry(len * 0.94, 0.05, width + 0.02), bodyMat);
    line.position.set(0, ride + h * 0.52, 0);
    g.add(line);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(len * 0.8, 0.14, width - 0.04), trim);
    sill.position.set(0, ride + 0.02, 0);
    g.add(sill);

    const cabX = -len * 0.01;
    const cabin = new THREE.Mesh(carCabinGeometry(cabinLen, width, cabinH), glass);
    cabin.position.set(cabX, ride + h - 0.02, 0);
    cabin.castShadow = false;
    g.add(cabin);

    // gloss-black pillars and a body-colour roof
    for (const px of [cabX - cabinLen * 0.3, cabX + cabinLen * 0.32]) {
      for (const sz of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, cabinH * 0.92, 0.07), trim);
        pillar.position.set(px, ride + h + cabinH * 0.5, sz * (width / 2 - 0.27));
        g.add(pillar);
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(cabinLen * 0.5, 0.08, width * 0.66), bodyMat);
    roof.position.set(cabX + cabinLen * 0.03, ride + h + cabinH - 0.02, 0);
    roof.castShadow = false;
    g.add(roof);

    // mirrors
    for (const sz of [-1, 1]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.2), trim);
      mir.position.set(cabX + cabinLen * 0.46, ride + h + cabinH * 0.32, sz * (width / 2 + 0.03));
      g.add(mir);
    }

    // wheels, set into shallow arches
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wx = sx * (len / 2 - wheelR - 0.3);
        const wz = sz * (width / 2 - 0.02);
        const wheel = wheelFor(wheelR);
        wheel.position.set(wx, wheelR, wz);
        g.add(wheel);
        const arch = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 1.08, wheelR * 1.08, 0.05, 18, 1, true), trim);
        arch.rotation.x = Math.PI / 2;
        arch.position.set(wx, wheelR, wz + sz * 0.02);
        g.add(arch);
      }
    }

    // door shut lines and a bright belt strip along the base of the glass
    const crease = new THREE.Mesh(new THREE.BoxGeometry(len * 0.62, 0.022, width + 0.006), trim);
    crease.position.set(0.1, ride + h * 0.72, 0);
    g.add(crease);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(cabinLen * 0.92, 0.028, width * 0.72), chrome);
    belt.position.set(cabX, ride + h + 0.005, 0);
    g.add(belt);

    // front end: slim LED signature, wide grille, lower intake
    for (const sz of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.46), head);
      lens.position.set(len / 2 - 0.05, ride + h * 0.66, sz * (width / 2 - 0.44));
      g.add(lens);
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.5), chrome);
      drl.position.set(len / 2 - 0.03, ride + h * 0.74, sz * (width / 2 - 0.44));
      g.add(drl);
      const rear = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.5), tail);
      rear.position.set(-len / 2 + 0.04, ride + h * 0.68, sz * (width / 2 - 0.42));
      g.add(rear);
    }
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, width * 0.52), trim);
    grille.position.set(len / 2 - 0.02, ride + h * 0.42, 0);
    g.add(grille);
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, width * 0.5), chrome);
    grilleBar.position.set(len / 2 + 0.01, ride + h * 0.5, 0);
    g.add(grilleBar);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, width * 0.7), trim);
    intake.position.set(len / 2 - 0.1, ride + 0.06, 0);
    g.add(intake);
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, width * 0.62), trim);
    diffuser.position.set(-len / 2 + 0.08, ride + 0.06, 0);
    g.add(diffuser);
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, width * 0.62), tail);
    rearBar.position.set(-len / 2 + 0.02, ride + h * 0.62, 0);
    g.add(rearBar);

    const blob = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.1, width * 1.45), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.045;
    g.add(blob);

    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(10, width * 1.7),
      new THREE.MeshBasicMaterial({
        color: "#ffd9a8",
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(len / 2 + 4.8, 0.05, 0);
    g.add(beam);

    const lane = i % 2 === 0 ? ROAD_Z - 4.2 : ROAD_Z + 4.2;
    const dir = i % 2 === 0 ? 1 : -1;
    g.rotation.y = dir > 0 ? 0 : Math.PI;
    g.position.set(-160 + i * 36, 0, lane);
    group.add(g);
    cars.push({ group: g, speed: 11 + (i % 4) * 2.5, lane, offset: -160 + i * 36 });
  }

  const update = (time: number) => {
    cars.forEach((car) => {
      const dir = car.lane < ROAD_Z ? 1 : -1;
      const travel = (time * car.speed + car.offset * dir + 320) % 320;
      car.group.position.x = dir > 0 ? -160 + travel : 160 - travel;
    });
  };

  return { group, update };
}

/* -------------------------------- building ------------------------------- */

/* ------------------------------ floor fit-out ---------------------------- */

type MirrorRef = { mesh: THREE.Mesh; pos: THREE.Vector3; normal: THREE.Vector3 };

function makeBuilding(lowPower: boolean, scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const group = new THREE.Group();

  const concrete = mat({ color: "#9a958c", roughness: 0.9, metalness: 0.05, envMapIntensity: 0.6 });
  const concreteDark = mat({ color: "#3c3d42", roughness: 0.85, metalness: 0.1, envMapIntensity: 0.5 });
  const spandrel = mat({ color: "#2b2e33", roughness: 0.42, metalness: 0.65, envMapIntensity: 1.2 });
  const mullion = mat({ color: "#22262b", roughness: 0.35, metalness: 0.8, envMapIntensity: 1.4 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#5d7c90",
    roughness: 0.08,
    metalness: 0.0,
    transparent: true,
    opacity: 0.44,
    envMapIntensity: 0.65,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const steel = mat({ color: "#8d9298", roughness: 0.45, metalness: 0.8 });
  const ember = new THREE.MeshStandardMaterial({
    color: "#ffc49a",
    emissive: new THREE.Color("#ffb98c"),
    emissiveIntensity: 0.32,
    roughness: 0.7,
  });

  const floors: THREE.Group[] = [];
  const frontFacades: THREE.Group[] = [];
  const backFacades: THREE.Group[] = [];
  // the bathroom mirror on each level, and the levels whose mirror already
  // carries a capture
  const mirrorsByFloor: MirrorRef[][] = [];
  const baked = new Set<number>();
  let pendingMirror: number | null = null;

  const addFacade = (
    floor: THREE.Group,
    axis: 0 | 1,
    sign: 1 | -1,
    y0: number,
    y1: number,
    skipGlass: boolean
  ) => {
    const h = y1 - y0;
    const span = axis === 0 ? W : D;
    const inset = span / 2 - 0.16;
    const cx = axis === 0 ? 0 : sign * inset;
    const cz = axis === 0 ? sign * inset : 0;

    if (!skipGlass) {
      const pane = new THREE.Mesh(
        new THREE.PlaneGeometry(span - 0.5, h),
        glass
      );
      pane.position.set(cx, (y0 + y1) / 2, cz);
      if (axis === 1) pane.rotation.y = Math.PI / 2;
      floor.add(pane);
    }

    // mullions: verticals + horizontals, merged into one mesh
    const parts: THREE.BufferGeometry[] = [];
    const bays = 5;
    for (let b = 0; b <= bays; b++) {
      const t = -span / 2 + 0.3 + (b * (span - 0.6)) / bays;
      const g = new THREE.BoxGeometry(0.09, h, 0.12);
      if (axis === 0) g.translate(t, (y0 + y1) / 2, cz);
      else {
        g.rotateY(Math.PI / 2);
        g.translate(cx, (y0 + y1) / 2, t);
      }
      parts.push(g);
    }
    for (const y of [y0 + 0.04, y1 - 0.04]) {
      const g = new THREE.BoxGeometry(span - 0.2, 0.1, 0.14);
      if (axis === 0) g.translate(0, y, cz);
      else {
        g.rotateY(Math.PI / 2);
        g.translate(cx, y, 0);
      }
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    const m = new THREE.Mesh(merged, mullion);
    m.castShadow = false;
    floor.add(m);
  };

  for (let i = 0; i < FLOORS; i++) {
    const floor = new THREE.Group();
    floor.position.y = i * FLOOR_H;

    // slab + lit edge
    box(W, 0.36, D, concrete, 0, 0.18, 0, floor);
    const edge = box(W + 0.05, 0.035, D + 0.05, ember, 0, 0.36, 0, floor);
    edge.castShadow = false;
    edge.receiveShadow = false;

    // spandrel band around the slab
    const bandH = 0.52;
    box(W + 0.16, bandH, 0.22, spandrel, 0, 0.36 + bandH / 2, D / 2 - 0.05, floor);
    box(W + 0.16, bandH, 0.22, spandrel, 0, 0.36 + bandH / 2, -D / 2 + 0.05, floor);
    box(0.22, bandH, D + 0.16, spandrel, W / 2 - 0.05, 0.36 + bandH / 2, 0, floor);
    box(0.22, bandH, D + 0.16, spandrel, -W / 2 + 0.05, 0.36 + bandH / 2, 0, floor);

    // corner columns
    const cw = 0.62;
    const colH = FLOOR_H - 0.36;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(cw, colH, cw, concrete, sx * (W / 2 - cw / 2), 0.36 + colH / 2, sz * (D / 2 - cw / 2), floor);
      }
    }

    const gy0 = 0.36 + bandH;
    const gy1 = FLOOR_H - 0.04;
    // the front and back walls of every level are kept apart, so the level the
    // visitor is walking can be opened up while the rest stay glazed
    const frontFacade = new THREE.Group();
    const backFacade = new THREE.Group();
    addFacade(frontFacade, 0, 1, gy0, gy1, false);
    addFacade(backFacade, 0, -1, gy0, gy1, false);
    addFacade(floor, 1, 1, gy0, gy1, false);
    addFacade(floor, 1, -1, gy0, gy1, false);
    floor.add(frontFacade, backFacade);
    frontFacades.push(frontFacade);
    backFacades.push(backFacade);

    // at dusk the tower is the warmest thing in the picture: individual lit
    // windows in the same amber as the neighbouring blocks, not whole floors
    {
      const litCols = ["#ffd9a6", "#ffcf95", "#ffc98a", "#ffe0b6", "#f2b978"];
      const quads: THREE.BufferGeometry[] = [];
      let seed = i * 977 + 13;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const inset = 0.18;
      for (const f of [
        { axis: 0 as const, sign: 1 as const },
        { axis: 0 as const, sign: -1 as const },
        { axis: 1 as const, sign: 1 as const },
        { axis: 1 as const, sign: -1 as const },
      ]) {
        const span = f.axis === 0 ? W : D;
        const bays = 5;
        const bay = (span - 0.5) / bays;
        for (let b = 0; b < bays; b++) {
          if (rnd() > 0.6) continue;
          const wq = bay * (0.5 + rnd() * 0.28);
          const hq = (gy1 - gy0) * (0.45 + rnd() * 0.35);
          const offset = -span / 2 + 0.25 + bay * (b + 0.5);
          const g = new THREE.PlaneGeometry(wq, hq);
          const col = new THREE.Color(litCols[Math.floor(rnd() * litCols.length)]);
          col.multiplyScalar(0.8 + rnd() * 0.55);
          const n = g.attributes.position.count;
          const colors = new Float32Array(n * 3);
          for (let k = 0; k < n; k++) {
            colors[k * 3] = col.r;
            colors[k * 3 + 1] = col.g;
            colors[k * 3 + 2] = col.b;
          }
          g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
          const m = new THREE.Matrix4();
          if (f.axis === 0) {
            m.makeTranslation(offset, (gy0 + gy1) / 2, f.sign * (D / 2 - inset));
            if (f.sign < 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
          } else {
            m.makeTranslation(f.sign * (W / 2 - inset), (gy0 + gy1) / 2, offset);
            m.multiply(new THREE.Matrix4().makeRotationY(f.sign > 0 ? -Math.PI / 2 : Math.PI / 2));
          }
          g.applyMatrix4(m);
          quads.push(g);
        }
      }
      if (quads.length) {
        const litMesh = new THREE.Mesh(
          mergeGeometries(quads),
          new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })
        );
        litMesh.castShadow = false;
        litMesh.receiveShadow = false;
        floor.add(litMesh);
      }
    }

    // every level is fitted to the same standard; the palette and the
    // furniture change from one level to the next
    const flat = buildApartment(planFor(i), i, lowPower);
    floor.add(flat);
    mirrorsByFloor[i] = (flat.userData.mirrors as MirrorRef[] | undefined) ?? [];

    floors.push(floor);
    group.add(floor);
  }

  // roof
  const roof = new THREE.Group();
  roof.position.y = FLOORS * FLOOR_H;
  box(W, 0.4, D, concrete, 0, 0.2, 0, roof);
  const parapet = mat({ color: "#8b867d", roughness: 0.9 });
  box(W, 0.9, 0.3, parapet, 0, 0.85, D / 2 - 0.15, roof);
  box(W, 0.9, 0.3, parapet, 0, 0.85, -D / 2 + 0.15, roof);
  box(0.3, 0.9, D, parapet, W / 2 - 0.15, 0.85, 0, roof);
  box(0.3, 0.9, D, parapet, -W / 2 + 0.15, 0.85, 0, roof);
  box(2.2, 3.4, 2.2, concreteDark, -3, 2.1, -3, roof);

  // tower crane: mast, jib, counter-jib with its weight, and a cab
  const craneMat = mat({ color: "#e0b23c", roughness: 0.6, metalness: 0.35, envMapIntensity: 0.8 });
  const crane = new THREE.Group();
  const mastH = 15;
  for (const sx of [-0.45, 0.45]) {
    for (const sz of [-0.45, 0.45]) box(0.16, mastH, 0.16, craneMat, sx, mastH / 2, sz, crane);
  }
  for (let k = 0; k < 7; k++) {
    box(1.06, 0.12, 0.12, craneMat, 0, 1 + k * 2, 0.45, crane);
    box(1.06, 0.12, 0.12, craneMat, 0, 1 + k * 2, -0.45, crane);
    box(0.12, 0.12, 1.06, craneMat, 0.45, 1 + k * 2, 0, crane);
    box(0.12, 0.12, 1.06, craneMat, -0.45, 1 + k * 2, 0, crane);
  }
  // jib and counter-jib at the top
  box(0.7, 0.34, 13.5, craneMat, 0, mastH + 0.2, 5.6, crane);
  box(0.7, 0.34, 4.6, craneMat, 0, mastH + 0.2, -3.2, crane);
  box(0.9, 0.9, 1.1, craneMat, 0, mastH - 0.3, -5.0, crane); // counterweight
  box(1.0, 1.2, 1.0, mat({ color: "#4a5158", roughness: 0.7 }), 0.7, mastH - 1.4, 0.9, crane); // cab
  // A-frame tie from the mast head to the jib tip
  const tie = box(0.1, 0.1, 12.0, craneMat, 0, mastH + 1.4, 4.6, crane);
  tie.rotation.x = -0.09;
  box(0.16, 3.0, 0.16, craneMat, 0, mastH + 1.6, 0, crane);
  // hook line
  box(0.05, 6.5, 0.05, mat({ color: "#cfd4d8", roughness: 0.5 }), 0, mastH - 3.0, 8.6, crane);
  crane.position.set(-2.2, 0.4, -2.0);
  roof.add(crane);
  box(0.16, 9, 0.16, steel, 3.4, 4.9, 3.4, roof);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 12),
    new THREE.MeshStandardMaterial({
      color: "#ff2d2d",
      emissive: new THREE.Color("#ff2d2d"),
      emissiveIntensity: 3,
    })
  );
  beacon.position.set(3.4, 9.5, 3.4);
  roof.add(beacon);
  group.add(roof);
  floors.push(roof);

  const setBuild = (build: number) => {
    floors.forEach((floor, i) => {
      const total = floors.length;
      const local = clamp01((build - (i / total) * 0.8) / 0.2);
      const e = easeOut(local);
      const baseY = i * FLOOR_H;
      floor.position.y = baseY + (1 - e) * 18;
      floor.scale.setScalar(0.82 + 0.18 * e);
      floor.visible = local > 0.001;
    });
  };

  // one light rig, moved to whichever level the visitor is walking
  const lights = new THREE.Group();
  if (!lowPower) {
    // the room rig was bright enough to clip a small room to white: the
    // kitchen and the bathroom both lost their joinery in the glare
    const livingLight = new THREE.PointLight(0xffe0bb, 8, 16, 2);
    livingLight.position.set(-3.2, FLOOR_H - 0.6, -2.4);
    lights.add(livingLight);
    const hallLight = new THREE.PointLight(0xffe6c8, 6, 14, 2);
    hallLight.position.set(0, FLOOR_H - 0.6, 2.8);
    lights.add(hallLight);
    const kitchenLight = new THREE.PointLight(0xffe8cc, 4.5, 12, 2);
    kitchenLight.position.set(3.9, FLOOR_H - 0.5, -3.2);
    lights.add(kitchenLight);
    const frontLight = new THREE.PointLight(0xffe6c8, 3.5, 12, 2);
    frontLight.position.set(4.0, FLOOR_H - 0.5, 3.2);
    lights.add(frontLight);
  }
  group.add(lights);

  let walkFloor = -1;
  let keys = keysFor(planFor(PORTAL_FLOOR), PORTAL_FLOOR);
  const setWalkFloor = (index: number) => {
    const clamped = Math.max(0, Math.min(FLOORS - 1, Math.round(index)));
    if (clamped === walkFloor) return;
    walkFloor = clamped;
    keys = keysFor(planFor(clamped), clamped);
    pendingMirror = clamped;
    frontFacades.forEach((g, i) => {
      g.visible = i !== clamped;
    });
    backFacades.forEach((g, i) => {
      g.visible = i !== clamped;
    });
    lights.position.y = clamped * FLOOR_H;
  };
  // A bathroom mirror is captured once, on the frame after the walk arrives on
  // its level. It has to wait for the frame: the level is still climbing into
  // place when setWalkFloor runs, and a capture of a level mid-air is a capture
  // of nothing.
  const flushMirror = () => {
    if (pendingMirror === null) return;
    const i = pendingMirror;
    pendingMirror = null;
    if (baked.has(i)) return;
    const list = mirrorsByFloor[i];
    if (!list || !list.length) return;
    baked.add(i);
    const floor = floors[i];
    const wasVisible = floor ? floor.visible : false;
    if (floor) floor.visible = true;
    group.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    list[0].mesh.getWorldPosition(pos);
    // probe a little way out into the room instead of exactly on the glass:
    // the mirror's own frame and the vanity are within a centimetre of the
    // surface, and a capture taken there is a capture of the frame
    const normal = list[0].normal.clone().normalize();
    pos.addScaledVector(normal, 0.8);
    bakeMirror(renderer, scene, pos, mirrorsByFloor.flat().map((r) => r.mesh));
    if (floor) floor.visible = wasVisible;
  };

  setWalkFloor(walkStore.floor);

  return {
    group,
    setBuild,
    setWalkFloor,
    flushMirror,
    cameraAt: (p: number, outPos: THREE.Vector3, outLook: THREE.Vector3) =>
      sample(keys, p, outPos, outLook),
    glass,
    ember,
  };
}

/* --------------------------------- crane --------------------------------- */

function makeCrane() {
  const root = new THREE.Group();
  root.position.copy(CRANE_POS);

  const steel = mat({ color: "#c9ccd2", roughness: 0.42, metalness: 0.8 });
  const dark = mat({ color: "#4a4d53", roughness: 0.6, metalness: 0.5 });

  const mw = 1.5;
  const postGeo = new THREE.BoxGeometry(0.16, MAST_H, 0.16);
  const posts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const g = postGeo.clone();
      g.translate((sx * mw) / 2, MAST_H / 2, (sz * mw) / 2);
      posts.push(g);
    }
  }
  const braceGeos: THREE.BufferGeometry[] = [];
  const step = 2.6;
  for (let y = step; y < MAST_H; y += step) {
    const hx = new THREE.BoxGeometry(mw, 0.1, 0.1);
    hx.translate(0, y, mw / 2);
    const hx2 = new THREE.BoxGeometry(mw, 0.1, 0.1);
    hx2.translate(0, y, -mw / 2);
    const hz = new THREE.BoxGeometry(0.1, 0.1, mw);
    hz.translate(mw / 2, y, 0);
    const hz2 = new THREE.BoxGeometry(0.1, 0.1, mw);
    hz2.translate(-mw / 2, y, 0);
    braceGeos.push(hx, hx2, hz, hz2);
    const len = Math.hypot(mw, step);
    const diag = new THREE.BoxGeometry(0.08, len, 0.08);
    diag.rotateZ(Math.atan2(mw, step) * ((y / step) % 2 === 0 ? 1 : -1));
    diag.translate(0, y - step / 2, mw / 2);
    braceGeos.push(diag);
  }
  const mastGeo = mergeGeometries([...posts, ...braceGeos]);
  const mast = new THREE.Mesh(mastGeo, steel);
  mast.castShadow = true;
  root.add(mast);

  box(3.2, 0.8, 3.2, dark, 0, 0.4, 0, root);

  const slew = new THREE.Group();
  slew.position.y = MAST_H;
  root.add(slew);

  const jibLen = 34;
  const counterLen = 12;

  const chord = (len: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.14), steel);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  };
  slew.add(chord(jibLen, jibLen / 2, 0, 0.55));
  slew.add(chord(jibLen, jibLen / 2, 0, -0.55));
  slew.add(chord(jibLen, jibLen / 2, 1.1, 0));
  slew.add(chord(counterLen, -counterLen / 2, 0, 0.55));
  slew.add(chord(counterLen, -counterLen / 2, 0, -0.55));
  slew.add(chord(counterLen, -counterLen / 2, 1.1, 0));

  for (let x = 1.4; x < jibLen; x += 2.2) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), steel);
    v.position.set(x, 0.55, 0);
    slew.add(v);
  }

  box(2.6, 1.6, 2.6, dark, -counterLen + 1.6, -0.9, 0, slew);
  const cab = box(2.2, 2.0, 2.0, mat({ color: "#2c2f35", roughness: 0.5, metalness: 0.3 }), -1.4, -1.5, 1.4, slew);
  cab.castShadow = true;

  const trolley = box(1.3, 0.5, 1.5, dark, 12, -0.3, 0, slew);
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 1, 6),
    mat({ color: "#20232a", roughness: 0.8 })
  );
  cable.geometry.translate(0, -0.5, 0);
  slew.add(cable);

  const hookBlock = new THREE.Group();
  box(1.0, 0.7, 1.0, dark, 0, 0, 0, hookBlock);
  box(1.05, 0.12, 1.05, new THREE.MeshStandardMaterial({
    color: "#ff5a1f",
    emissive: new THREE.Color("#ff5a1f"),
    emissiveIntensity: 1.6,
  }), 0, -0.3, 0, hookBlock);
  slew.add(hookBlock);

  const load = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.4, 4.2),
    mat({ color: "#b3aca0", roughness: 0.9 })
  );
  load.castShadow = true;
  slew.add(load);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshStandardMaterial({
      color: "#ff2d2d",
      emissive: new THREE.Color("#ff2d2d"),
      emissiveIntensity: 3,
    })
  );
  beacon.position.set(0, 1.6, 0);
  slew.add(beacon);

  const update = (build: number, time: number) => {
    slew.rotation.y = -1.05 + build * 1.55 + Math.sin(time * 0.09) * 0.07;

    const topY = 0.5 + build * (FLOORS * FLOOR_H + 2);
    const desiredHookY = Math.min(MAST_H - 2, topY + 5.5 + Math.sin(time * 0.6) * 0.5);
    const localHookY = desiredHookY - MAST_H;

    const tx = 9 + Math.sin(build * Math.PI * 1.6) * 5.5;
    trolley.position.x = tx;
    cable.position.set(tx, -0.05, 0);
    cable.scale.y = Math.max(1, -localHookY);
    hookBlock.position.set(tx, localHookY, 0);
    load.position.set(tx, localHookY - 0.75, 0);
    load.visible = build > 0.02 && build < 0.97;

    (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity =
      Math.sin(time * 2.2) > 0.6 ? 3 : 0.4;
  };

  return { root, update };
}

/* ------------------------------ surroundings ---------------------------- */

function windowTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 3; y < 126; y += 7) {
      for (let x = 3; x < 126; x += 7) {
        if (Math.random() < 0.3) {
          const warm = Math.random() < 0.7;
          ctx.fillStyle = warm
            ? `rgba(255,196,138,${0.3 + Math.random() * 0.6})`
            : `rgba(160,196,255,${0.2 + Math.random() * 0.45})`;
          ctx.fillRect(x, y, 4, 3);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function tvTexture() {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 180;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 180);
    g.addColorStop(0, "#8ec6ef");
    g.addColorStop(0.45, "#3f7fb8");
    g.addColorStop(0.62, "#1d4463");
    g.addColorStop(1, "#0a1a26");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 320, 180);

    const sun = ctx.createRadialGradient(232, 62, 4, 232, 62, 46);
    sun.addColorStop(0, "rgba(255,240,205,0.95)");
    sun.addColorStop(1, "rgba(255,240,205,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(150, 0, 170, 130);

    ctx.fillStyle = "rgba(8,22,34,0.9)";
    ctx.fillRect(0, 120, 320, 60);
    ctx.fillStyle = "rgba(12,32,48,0.75)";
    for (let i = 0; i < 7; i++) {
      const w = 18 + ((i * 37) % 40);
      const h = 14 + ((i * 23) % 34);
      ctx.fillRect(18 + i * 44, 120 - h, w, h);
    }
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(0, 0, 320, 180);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------- horizon -------------------------------- */

// A bounded world: a planted berm ring, a treeline and a distant skyline,
// so the ground never runs off to nothing.
function makeHorizon() {
  const group = new THREE.Group();

  let seed = 20261229;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  // planted berm: a ring of low green mounds that hides the edge of the plane
  const mounds: THREE.BufferGeometry[] = [];
  const bermCount = 72;
  for (let i = 0; i < bermCount; i++) {
    const a = (i / bermCount) * Math.PI * 2;
    const r = 176 + Math.sin(i * 1.7) * 8;
    const g = new THREE.SphereGeometry(1, 8, 6);
    g.scale(30, 7 + (i % 3) * 2.5, 22);
    g.translate(Math.cos(a) * r, -3.5, Math.sin(a) * r);
    mounds.push(g);
  }
  const berm = new THREE.Mesh(mergeGeometries(mounds), mat({ color: "#25301f", roughness: 1 }));
  berm.castShadow = false;
  berm.receiveShadow = false;
  group.add(berm);

  // treeline in front of the berm
  const trunks: THREE.BufferGeometry[] = [];
  const canopyA: THREE.BufferGeometry[] = [];
  const canopyB: THREE.BufferGeometry[] = [];
  const treeCount = 190;
  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + rnd() * 0.03;
    const r = 132 + rnd() * 34;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 7 + rnd() * 9;
    const trunk = new THREE.CylinderGeometry(0.3, 0.5, h * 0.5, 5);
    trunk.translate(x, h * 0.25, z);
    trunks.push(trunk);
    const crown = new THREE.SphereGeometry(h * 0.34, 8, 6);
    crown.scale(1, 1.25 + rnd() * 0.4, 1);
    crown.translate(x, h * 0.62, z);
    (i % 2 ? canopyA : canopyB).push(crown);
  }
  const trunkMesh = new THREE.Mesh(mergeGeometries(trunks), mat({ color: "#2f2419", roughness: 0.95 }));
  trunkMesh.castShadow = false;
  group.add(trunkMesh);
  for (const [parts, color] of [
    [canopyA, "#243c22"],
    [canopyB, "#1d311d"],
  ] as Array<[THREE.BufferGeometry[], string]>) {
    const m = new THREE.Mesh(mergeGeometries(parts), mat({ color, roughness: 1 }));
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }

  // distant city: real massing, floor rhythms and window grids, not flat slabs
  const styles = [
    { base: "#6b665e", glass: "#1b232b", lit: "#ffd9a6", bay: 3.0, floor: 3.4, chance: 0.3 },
    { base: "#57534a", glass: "#161d24", lit: "#ffcf95", bay: 2.5, floor: 3.1, chance: 0.22 },
    { base: "#7c746a", glass: "#1e2a33", lit: "#ffe0b6", bay: 3.5, floor: 3.6, chance: 0.36 },
    { base: "#4a4640", glass: "#141a20", lit: "#ffc98a", bay: 2.2, floor: 3.0, chance: 0.18 },
  ];

  const facadeMaps = (base: string, glass: string, lit: string, chance: number) => {
    const size = 64;
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      return c;
    };
    const colorC = mk();
    const emisC = mk();
    const ctx = colorC.getContext("2d")!;
    const ex = emisC.getContext("2d")!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    ex.fillStyle = "#000";
    ex.fillRect(0, 0, size, size);
    // one bay x one floor: a recessed window with a sill and a slab shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(0, size - 6, size, 6);
    ctx.fillStyle = glass;
    ctx.fillRect(12, 10, 40, 38);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(12, 10, 40, 4);
    if (Math.random() < chance) {
      ctx.fillStyle = lit;
      ctx.fillRect(13, 11, 38, 36);
      ex.fillStyle = lit;
      ex.fillRect(13, 11, 38, 36);
    }
    const map = new THREE.CanvasTexture(colorC);
    const emissiveMap = new THREE.CanvasTexture(emisC);
    for (const t of [map, emissiveMap]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
    }
    return { map, emissiveMap };
  };

  const styleGeo: THREE.BufferGeometry[][] = styles.map(() => []);
  const trims: THREE.BufferGeometry[] = [];
  const trimMat = mat({ color: "#6f6a62", roughness: 0.92 });
  const darkTrim = mat({ color: "#2e2c2a", roughness: 0.95 });

  const rings = [
    { count: 74, rMin: 236, rMax: 278, hMin: 16, hMax: 58 },
    { count: 58, rMin: 296, rMax: 356, hMin: 34, hMax: 108 },
  ];

  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const si = Math.floor(rnd() * styles.length);
      const style = styles[si];
      const a = (i / ring.count) * Math.PI * 2 + rnd() * 0.05;
      const r = ring.rMin + rnd() * (ring.rMax - ring.rMin);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const w = 12 + rnd() * 24;
      const d = 12 + rnd() * 24;
      let h = ring.hMin + rnd() * (ring.hMax - ring.hMin);
      // every so often a tower, and a setback on the taller ones
      if (rnd() > 0.82) h *= 1.35;
      const bay = style.bay * (0.85 + rnd() * 0.4);
      const floor = style.floor * (0.9 + rnd() * 0.25);

      const mass = new THREE.BoxGeometry(w, h, d);
      const uv = mass.getAttribute("uv") as THREE.BufferAttribute;
      const ux = Math.max(2, Math.round(w / bay));
      const uy = Math.max(2, Math.round(h / floor));
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, uv.getX(k) * ux, uv.getY(k) * uy);
      }
      mass.translate(x, h / 2 - 1, z);
      styleGeo[si].push(mass);

      if (h > 46 && rnd() > 0.45) {
        const upperH = h * (0.16 + rnd() * 0.14);
        const upper = new THREE.BoxGeometry(w * 0.62, upperH, d * 0.62);
        const uv2 = upper.getAttribute("uv") as THREE.BufferAttribute;
        for (let k = 0; k < uv2.count; k++) {
          uv2.setXY(k, uv2.getX(k) * ux * 0.62, uv2.getY(k) * Math.round(upperH / floor));
        }
        upper.translate(x, h - 1 + upperH / 2, z);
        styleGeo[si].push(upper);
      }

      // parapet ring so the roof reads as a roof
      const cap = new THREE.BoxGeometry(w + 0.6, 1.0, d + 0.6);
      cap.translate(x, h - 0.6, z);
      trims.push(cap);

      if (rnd() > 0.55) {
        const plant = new THREE.BoxGeometry(w * 0.3, 2.6, d * 0.3);
        plant.translate(x + w * 0.12, h + 1.0, z - d * 0.1);
        trims.push(plant);
      }
    }
  }

  styles.forEach((style, si) => {
    if (!styleGeo[si].length) return;
    const maps = facadeMaps(style.base, style.glass, style.lit, style.chance);
    const m = new THREE.Mesh(
      mergeGeometries(styleGeo[si]),
      new THREE.MeshStandardMaterial({
        map: maps.map,
        emissive: new THREE.Color("#ffffff"),
        emissiveMap: maps.emissiveMap,
        emissiveIntensity: 0.85,
        roughness: 0.92,
        metalness: 0.08,
        envMapIntensity: 0.4,
      })
    );
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  });

  const trimMesh = new THREE.Mesh(mergeGeometries(trims), trimMat);
  trimMesh.castShadow = false;
  const plantMesh = new THREE.Mesh(mergeGeometries(trims.map((g) => g.clone())), darkTrim);
  plantMesh.visible = false;
  group.add(trimMesh);

  return group;
}

/* ------------------------------ city blocks ------------------------------ */

// A real building: mass, floor bands, a window grid on every face, a lit
// ground floor and a roofscape. Merged per building so a whole block costs a
// handful of draw calls.
function makeCityBuilding(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  seed: number
) {
  const group = new THREE.Group();
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };

  const shellTones = ["#6d6862", "#5d5751", "#787168", "#514c47"];
  const shell = mat({
    color: shellTones[Math.floor(rnd() * shellTones.length)],
    roughness: 0.92,
    metalness: 0.06,
    envMapIntensity: 0.5,
  });
  const bandMat = mat({ color: "#3f3b36", roughness: 0.88, metalness: 0.08 });
  const parapetMat = mat({ color: "#7a746b", roughness: 0.9 });
  const roofMat = mat({ color: "#2f2c29", roughness: 0.95 });
  const paneLit = new THREE.MeshStandardMaterial({
    color: "#ffd9a8",
    emissive: new THREE.Color("#ffcf9a"),
    emissiveIntensity: 1.05,
    roughness: 0.45,
  });
  const paneDark = new THREE.MeshStandardMaterial({
    color: "#131920",
    roughness: 0.2,
    metalness: 0.55,
    envMapIntensity: 1.3,
  });
  const shopGlow = new THREE.MeshStandardMaterial({
    color: "#ffe2b8",
    emissive: new THREE.Color("#ffd0a0"),
    emissiveIntensity: 1.0,
    roughness: 0.4,
  });

  const mass = box(w, h, d, shell, 0, h / 2, 0, group);
  mass.castShadow = false;
  mass.receiveShadow = false;

  const floorH = 3.05 + rnd() * 0.7;
  const floors = Math.max(2, Math.round(h / floorH));
  const bayPitch = 2.2 + rnd() * 1.1;
  const windowRatio = 0.5 + rnd() * 0.22;
  const balconyStyle = rnd();

  const bands: THREE.BufferGeometry[] = [];
  for (let f = 1; f < floors; f++) {
    const g = new THREE.BoxGeometry(w + 0.4, 0.24, d + 0.4);
    g.translate(0, f * floorH, 0);
    bands.push(g);
  }
  const bandMesh = new THREE.Mesh(mergeGeometries(bands), bandMat);
  bandMesh.castShadow = false;
  group.add(bandMesh);

  const lit: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const faces: Array<{ span: number; place: (g: THREE.BufferGeometry) => void }> = [
    { span: w, place: (g) => g.translate(0, 0, d / 2 + 0.03) },
    { span: w, place: (g) => { g.rotateY(Math.PI); g.translate(0, 0, -d / 2 - 0.03); } },
    { span: d, place: (g) => { g.rotateY(Math.PI / 2); g.translate(w / 2 + 0.03, 0, 0); } },
    { span: d, place: (g) => { g.rotateY(-Math.PI / 2); g.translate(-w / 2 - 0.03, 0, 0); } },
  ];

  for (const face of faces) {
    const bays = Math.max(2, Math.round(face.span / bayPitch));
    const pitch = face.span / bays;
    const winW = pitch * windowRatio;
    for (let f = 1; f < floors; f++) {
      const y = f * floorH + floorH * 0.52;
      for (let b = 0; b < bays; b++) {
        const cx = -face.span / 2 + pitch * (b + 0.5);
        const placed = new THREE.PlaneGeometry(winW, floorH * 0.56);
        placed.translate(cx, y, 0);
        face.place(placed);
        (rnd() < 0.34 ? lit : dark).push(placed);
      }
    }
  }

  const litMesh = new THREE.Mesh(mergeGeometries(lit), paneLit);
  litMesh.castShadow = false;
  group.add(litMesh);
  const darkMesh = new THREE.Mesh(mergeGeometries(dark), paneDark);
  darkMesh.castShadow = false;
  group.add(darkMesh);

  const shops: THREE.BufferGeometry[] = [];
  const shopH = 2.5;
  const shopFaces: Array<[number, number, number, number]> = [
    [w * 0.86, shopH, 0, d / 2 + 0.05],
    [w * 0.86, shopH, 0, -d / 2 - 0.05],
    [d * 0.86, shopH, w / 2 + 0.05, 0],
    [d * 0.86, shopH, -w / 2 - 0.05, 0],
  ];
  shopFaces.forEach(([sw, sh, sx, sz], i) => {
    const g = new THREE.PlaneGeometry(sw, sh);
    if (i >= 2) g.rotateY(i === 2 ? Math.PI / 2 : -Math.PI / 2);
    g.translate(sx, 1.5, sz);
    shops.push(g);
  });
  const shopMesh = new THREE.Mesh(mergeGeometries(shops), shopGlow);
  shopMesh.castShadow = false;
  group.add(shopMesh);

  if (balconyStyle > 0.55) {
    const slabs: THREE.BufferGeometry[] = [];
    for (let f = 2; f < floors; f += 2) {
      const g = new THREE.BoxGeometry(w * 0.42, 0.14, 0.9);
      g.translate(-w * 0.2, f * floorH + 0.12, d / 2 + 0.4);
      slabs.push(g);
    }
    const balc = new THREE.Mesh(mergeGeometries(slabs), parapetMat);
    balc.castShadow = false;
    group.add(balc);
  }
  if (balconyStyle < 0.3) {
    const fins: THREE.BufferGeometry[] = [];
    const count = Math.max(3, Math.round(w / 3));
    for (let i = 0; i < count; i++) {
      const g = new THREE.BoxGeometry(0.22, h * 0.96, 0.5);
      g.translate(-w / 2 + (w / count) * (i + 0.5), h / 2, d / 2 + 0.2);
      fins.push(g);
    }
    const finMesh = new THREE.Mesh(mergeGeometries(fins), bandMat);
    finMesh.castShadow = false;
    group.add(finMesh);
  }

  const cap = box(w + 0.5, 0.5, d + 0.5, parapetMat, 0, h + 0.1, 0, group);
  cap.castShadow = false;
  const plant = box(w * 0.3, 2.4, d * 0.3, roofMat, w * 0.15, h + 1.4, -d * 0.12, group);
  plant.castShadow = false;
  if (rnd() > 0.45) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 10), roofMat);
    tank.position.set(-w * 0.22, h + 1.6, d * 0.18);
    group.add(tank);
  }
  if (rnd() > 0.5) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 5), roofMat);
    mast.position.set(w * 0.28, h + 3.4, d * 0.24);
    group.add(mast);
  }

  group.position.set(x, 0, z);
  return group;
}

function makeContext() {
  const group = new THREE.Group();

  // x, z, width, height, depth - kept clear of the road and the tower plaza
  const blocks: Array<[number, number, number, number, number]> = [
    [-112, -88, 26, 34, 22],
    [-142, 42, 30, 26, 26],
    [96, -124, 30, 40, 24],
    [124, 48, 26, 30, 26],
    [-74, 118, 30, 12, 22],
    [82, 108, 22, 26, 22],
    [-186, -146, 40, 48, 30],
    [172, -44, 24, 14, 24],
    [-46, -4, 22, 20, 18],
    [50, -2, 20, 16, 18],
    [-96, 62, 24, 22, 20],
    [96, 66, 22, 18, 20],
    [-58, -34, 18, 26, 16],
    [62, -30, 16, 21, 15],
    [-118, 4, 20, 15, 18],
    [128, 6, 18, 24, 17],
  ];

  blocks.forEach(([x, z, w, h, d], i) => {
    group.add(makeCityBuilding(x, z, w, d, h, 1013 + i * 7919));
  });

  return group;
}

function makeParticles(count: number) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 220;
    positions[i * 3 + 1] = Math.random() * 100;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 220;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: "#e8dcc8",
    size: 0.2,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return points;
}

/* -------------------------------- camera --------------------------------- */

type Key = {
  p: number;
  pos: [number, number, number];
  look: [number, number, number];
  of?: string;
  // a beat: the lens is looking at one thing. the walls are cleared harder at
  // these frames, because a beat is the picture the visitor actually reads
  hold?: boolean;
};

const EYE = 1.8;
// The camera runs on its own progress scale, and the page feeds it through the
// walk track rather than through the page's own length. These are shares of
// that tour, not of the document:
//   0.00 - 0.10  the tower from outside, while the site is still being read
//   0.10 - 0.16  the climb to the chosen level and the approach to the door
//   0.16 - 0.86  the walk through the flat
//   0.86 - 1.00  the way out of the door and the pull back behind the tower
const EXT_TO = 0.1;
const WALK_FROM = 0.16;
const WALK_TO = 0.86;

// the tower seen from outside, before the walk starts
const EXTERIOR: Key[] = ([
  { p: 0.0, pos: [78, 44, 96], look: [0, 32, 0] },
  { p: 0.214, pos: [74, 40, 88], look: [0, 31, 0] },
  { p: 0.393, pos: [80, 32, 82], look: [0, 27, 0] },
  { p: 0.607, pos: [104, 36, 78], look: [0, 29, 0] },
  { p: 0.786, pos: [86, 48, 66], look: [0, 34, 0] },
  { p: 0.929, pos: [-96, 54, 82], look: [0, 34, 0] },
  { p: 1.0, pos: [-58, 40, 58], look: [0, 30, 0] },
] as Key[]).map((k) => ({ ...k, p: k.p * EXT_TO }));

const OUTWARD: Record<string, [number, number]> = {
  front: [0, 1],
  back: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

// The camera path for one level, built from the plan's stops: climb to the
// level, in through the entry, a beat at every doorway and inside every room,
// then out through the exit.
function keysFor(plan: Plan, floor: number): Key[] {
  const elev = floor * FLOOR_H;
  const y = elev + EYE;
  const keys: Key[] = [...EXTERIOR];
  const stops = plan.stops;
  const entry = stops[0];
  const exitStop = stops[stops.length - 1];

  const A0 = EXTERIOR[EXTERIOR.length - 1].p;
  const span = WALK_FROM - A0;
  const approach: Array<[number, [number, number, number], [number, number, number]]> = [
    [0.34, [-30, elev + 15, 42], [0, y - 0.8, 2]],
    [0.66, [-6, elev + 7.5, 24], [entry.pos[0], y - 0.4, entry.pos[1]]],
    [0.86, [entry.pos[0] * 0.8, y + 0.35, 11], [entry.pos[0], y - 0.15, entry.pos[1]]],
  ];
  for (const [t, pos, look] of approach) {
    keys.push({ p: A0 + span * t, pos, look });
  }

  // ---- pacing ---------------------------------------------------------
  // The walk used to be a sprint between dead stops: the lens stood perfectly
  // still for a beat, then crossed the whole room in the same number of pixels,
  // which is what made a level feel violent rather than walked. Now every
  // segment's share of the scroll is set by how far it travels (and how far it
  // turns), so the camera holds one walking pace, and a beat is a slow creep
  // towards the thing you are looking at instead of a freeze.
  const CREEP_LEN = 0.45; // metres the lens creeps in at a beat
  const CREEP_W = 1.5; // the share of scroll that creep gets, i.e. how slow

  type Pt = {
    pos: [number, number, number];
    look: [number, number, number];
    of?: string;
    hold?: boolean;
    w: number;
  };
  const pts: Pt[] = [];
  const angle = (
    a: [number, number, number],
    b: [number, number, number]
  ): number => {
    const la = Math.hypot(a[0], a[1], a[2]) || 1;
    const lb = Math.hypot(b[0], b[1], b[2]) || 1;
    const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
    return Math.acos(Math.max(-1, Math.min(1, dot)));
  };
  // w is the segment leading INTO this point: the metres travelled plus a
  // weight for turning, so a doorway turn is not done at walking speed
  const step = (
    pos: [number, number, number],
    look: [number, number, number],
    extra: { of?: string; hold?: boolean; w?: number } = {}
  ) => {
    const prev = pts[pts.length - 1];
    let w = extra.w ?? 0;
    if (!w) {
      if (prev) {
        const d = Math.hypot(pos[0] - prev.pos[0], pos[1] - prev.pos[1], pos[2] - prev.pos[2]);
        const turn = angle(
          [prev.look[0] - prev.pos[0], prev.look[1] - prev.pos[1], prev.look[2] - prev.pos[2]],
          [look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]
        );
        w = Math.max(0.25, d) + 0.55 * turn;
      } else w = 0.001;
    }
    pts.push({ pos, look, of: extra.of, hold: extra.hold, w });
  };
  // the creep at a beat: one small step towards what you are looking at, kept
  // well short of it so the lens never ends up inside the furniture
  const creep = (
    pos: [number, number, number],
    look: [number, number, number]
  ): [number, number, number] => {
    const dx = look[0] - pos[0];
    const dz = look[2] - pos[2];
    const len = Math.hypot(dx, dz) || 1;
    const room = Math.max(0, len - 1.1);
    const amount = Math.min(CREEP_LEN, room);
    return [pos[0] + (dx / len) * amount, pos[1], pos[2] + (dz / len) * amount];
  };

  // the premium living room carries its own furniture, laid out from the room's
  // own axes, so the plan's door side is not where its media wall is. On the
  // floor that has that room, shoot it from the camera built with it, or the
  // walk stands the lens against the TV.
  // every floor now carries the premium living room, so every floor shoots it
  // from the camera that was built with it
  const premiumRoom = plan.rooms.find((r) => r.kind === "living");
  const pc = premiumRoom ? premiumCamera(premiumRoom) : null;
  const premiumStops = new Set(["living:door", "living:in", "living:wide"]);
  const pull: Record<string, number> = { "living:door": 0, "living:in": -0.55, "living:wide": 0.45 };

  const at = (stop: { pos: [number, number] }): [number, number, number] => [
    stop.pos[0],
    y,
    stop.pos[1],
  ];
  // look slightly down into the room, so the frame holds furniture and floor
  // rather than sky and glazing
  const lookAt = (stop: { look: [number, number]; aim?: number }): [number, number, number] => [
    stop.look[0],
    y - (stop.aim ?? 0.5),
    stop.look[1],
  ];

  // the camera that was built with the premium room, or the plan's own stop
  const shot = (
    stop: { pos: [number, number]; look: [number, number]; aim?: number; of: string }
  ): [[number, number, number], [number, number, number]] => {
    if (pc && premiumStops.has(stop.of)) {
      const d = pull[stop.of] ?? 0;
      const dx = pc.look[0] - pc.pos[0];
      const dz = pc.look[2] - pc.pos[2];
      const len = Math.hypot(dx, dz) || 1;
      // the wide shot steps back along its own aim, which on some plans put the
      // lens through the wall behind the room: a blank frame for a beat. Keep
      // the pulled position half a metre inside the room it is shooting.
      const rr = premiumRoom!.rect;
      const m = 0.45;
      const px = Math.max(rr.x0 + m, Math.min(rr.x1 - m, pc.pos[0] - (dx / len) * d));
      const pz = Math.max(rr.z0 + m, Math.min(rr.z1 - m, pc.pos[2] - (dz / len) * d));
      return [
        [px, elev + pc.pos[1], pz],
        [pc.look[0], elev + pc.look[1], pc.look[2]],
      ];
    }
    return [at(stop), lookAt(stop)];
  };

  const [entryPos, shotLook] = shot(entry);
  // standing in the hall at the flat's door, the plan's entry aim lands on the
  // living room's curtain a hand's width away, which is the tight shot on the
  // sheet. Look down the hall instead: you come in through the door and see the
  // flat, not the back of a curtain.
  const entryLook = ((): [number, number, number] => {
    const h = plan.hall;
    const inHall =
      entryPos[0] >= h.x0 && entryPos[0] <= h.x1 && entryPos[2] >= h.z0 && entryPos[2] <= h.z1;
    if (!inHall) return shotLook;
    if (h.x1 - h.x0 >= h.z1 - h.z0) {
      const farX = Math.abs(entryPos[0] - h.x0) > Math.abs(h.x1 - entryPos[0]) ? h.x0 : h.x1;
      return [farX, y - 0.35, entryPos[2]];
    }
    const farZ = Math.abs(entryPos[2] - h.z0) > Math.abs(h.z1 - entryPos[2]) ? h.z0 : h.z1;
    return [entryPos[0], y - 0.35, farZ];
  })();
  // in at the door: stand in the opening, then one slow step further in
  step(entryPos, entryLook, { hold: true });
  step(creep(entryPos, entryLook), entryLook, { hold: true, w: CREEP_W });
  for (let i = 1; i < stops.length; i++) {
    const stop = stops[i];
    const [sp, sl] = shot(stop);
    // between two rooms the straight line cuts through the wall they share, so
    // the camera walks out into the hall and in again. Without this the frame
    // goes blank for a beat as the lens passes through masonry.
    const prev = stops[i - 1];
    const roomAt = (pt: [number, number]) =>
      plan.rooms.find(
        (r) => pt[0] >= r.rect.x0 && pt[0] <= r.rect.x1 && pt[1] >= r.rect.z0 && pt[1] <= r.rect.z1
      );
    const a = roomAt(prev.pos);
    const b = roomAt(stop.pos);
    // Only cross the hall when the two stops are in DIFFERENT rooms. Two stops
    // inside the same room used to take the hall route as well, so the camera
    // walked out of the room and straight back in between every pair of its own
    // shots: the walk went round and returned to the same place, and a small
    // scroll moved it nowhere. That was the "very hard to move the camera".
    const roomToRoom = !!a && !!b && a !== b;
    if (roomToRoom) {
      // the opening is cut in the middle of the door wall, so the crossing has
      // to happen on the room's centre line. Aiming it at the stop's own
      // position put the camera half a metre off the opening, inside the wall.
      const doorOf = (r: typeof a, at: [number, number], inset: number): [number, number] => {
        if (!r) return at;
        const midX = (r.rect.x0 + r.rect.x1) / 2;
        const midZ = (r.rect.z0 + r.rect.z1) / 2;
        switch (r.door) {
          case "front":
            return [midX, r.rect.z1 - inset];
          case "back":
            return [midX, r.rect.z0 + inset];
          case "left":
            return [r.rect.x0 + inset, midZ];
          default:
            return [r.rect.x1 - inset, midZ];
        }
      };
      const mx = (prev.pos[0] + stop.pos[0]) / 2;
      const mz = (prev.pos[1] + stop.pos[1]) / 2;
      // walk the hall down its middle. At 45 cm off the wall the lens fills
      // with wall at a grazing angle for the whole crossing, which is what the
      // blank frames in the sheet are: a camera hugging a wall it never enters.
      const mx2 = Math.max(0.45, Math.min(1.0, (plan.hall.x1 - plan.hall.x0) / 2 - 0.25));
      const mz2 = Math.max(0.45, Math.min(1.0, (plan.hall.z1 - plan.hall.z0) / 2 - 0.25));
      const hx = Math.max(plan.hall.x0 + mx2, Math.min(plan.hall.x1 - mx2, mx));
      const hz = Math.max(plan.hall.z0 + mz2, Math.min(plan.hall.z1 - mz2, mz));
      // the doorway is a narrow gap in the wall, so the camera has to cross it
      // square on: two points on the door's centre line, one either side of the
      // wall. A single diagonal from room to hall clips the wall beside it.
      const outIn = doorOf(a, prev.pos, 0.35);
      const outOut = doorOf(a, prev.pos, -0.35);
      const inOut = doorOf(b, stop.pos, -0.35);
      const inIn = doorOf(b, stop.pos, 0.35);
      // line up on the opening from a metre back inside the room before going
      // through it. Cutting straight from a stop to the doorway drags the lens
      // across the face of the door wall, off the opening, and the frame fills
      // with masonry for the beat it takes to cross.
      const outAim = doorOf(a, prev.pos, 1.25);
      step([outAim[0], y, outAim[1]], [outOut[0], y - 0.1, outOut[1]]);
      step([outIn[0], y, outIn[1]], [outOut[0], y - 0.1, outOut[1]]);
      step([outOut[0], y, outOut[1]], [hx, y - 0.15, hz]);
      // at the middle of the hall look down its length, not at the next door:
      // aiming at the door swings the lens past the corner between the two
      // rooms and the frame is half wall, which is the crowded corridor shot
      const hallLongX = plan.hall.x1 - plan.hall.x0 >= plan.hall.z1 - plan.hall.z0;
      const farX = Math.abs(hx - plan.hall.x0) > Math.abs(plan.hall.x1 - hx) ? plan.hall.x0 : plan.hall.x1;
      const farZ = Math.abs(hz - plan.hall.z0) > Math.abs(plan.hall.z1 - hz) ? plan.hall.z0 : plan.hall.z1;
      step([hx, y, hz], hallLongX ? [farX, y - 0.15, hz] : [hx, y - 0.15, farZ]);
      step([inOut[0], y, inOut[1]], [inIn[0], y - 0.1, inIn[1]]);
      step([inIn[0], y, inIn[1]], [sp[0], y - 0.2, sp[2]]);
      const inAim = doorOf(b, stop.pos, 1.25);
      step([inAim[0], y, inAim[1]], [sp[0], y - 0.2, sp[2]], { of: stop.of });
      step(sp, sl, { of: stop.of, hold: true });
    } else {
      step(sp, sl, { of: stop.of, hold: true });
    }
    // the beat: the lens does not stop, it takes one slow step further in
    step(creep(sp, sl), sl, { of: stop.of, hold: true, w: CREEP_W });
  }

  // ---- the way out ------------------------------------------------------
  // Out through the door, a few steps away from the facade, and only then up
  // and round to the back of the tower: the walk used to cut from the last
  // stop to a shot 100 m away in one move, which read as the camera vanishing
  // rather than leaving the building.
  const dir = OUTWARD[plan.exit] ?? [0, -1];
  const walkEnd = pts.length;
  const az0 = Math.atan2(dir[1], dir[0]);
  const FINAL: { pos: [number, number, number]; look: [number, number, number] } = {
    pos: [-62, 66, -78],
    look: [0, 22, 0],
  };
  const az1 = Math.atan2(FINAL.pos[2], FINAL.pos[0]);
  let dAz = az1 - az0;
  while (dAz > Math.PI) dAz -= Math.PI * 2;
  while (dAz < -Math.PI) dAz += Math.PI * 2;
  const outAt = (r: number): [number, number, number] => [
    exitStop.pos[0] + dir[0] * r,
    y + 0.1,
    exitStop.pos[1] + dir[1] * r,
  ];
  // the threshold, then two steps out of the flat with the lens still facing
  // the way you are walking
  step(outAt(0.5), [exitStop.pos[0] + dir[0] * 14, y - 0.2, exitStop.pos[1] + dir[1] * 14], { w: 0.9 });
  step(outAt(2.4), [exitStop.pos[0] + dir[0] * 16, y - 0.45, exitStop.pos[1] + dir[1] * 16], { w: 1.5 });
  step(outAt(6.0), [exitStop.pos[0] + dir[0] * 20, y - 0.7, exitStop.pos[1] + dir[1] * 20], { w: 2.0 });
  // now the turn: lift off the pavement, swing round the corner of the tower
  // and keep going until the whole building is in frame from behind
  const arc: Array<[number, number, number, number]> = [
    // radius from the tower, height, share of the swing done, weight
    [16, y + 5, 0.16, 2.4],
    [32, y + 14, 0.42, 3.0],
    [58, y + 28, 0.7, 3.2],
    [86, y + 39, 0.9, 3.2],
  ];
  for (const [r, h, s, w] of arc) {
    const az = az0 + dAz * s;
    step([Math.cos(az) * r, h, Math.sin(az) * r], [0, 22, 0], { w });
  }
  step(FINAL.pos, FINAL.look, { w: 2.4 });

  // Pace the walk by what it actually does. Every segment's share is measured
  // again from the finished geometry: metres travelled, plus a term for how far
  // the lens turns, and a beat gets a share that is a third of the walking
  // speed. Doing it here rather than while the points are pushed means a
  // segment that turned out longer than planned (a room shot built from the
  // room's own camera can land further from its door than the plan's stop) is
  // still walked at walking pace instead of being crossed in one flick.
  for (let i = 1; i < walkEnd; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]);
    const turn = angle(
      [a.look[0] - a.pos[0], a.look[1] - a.pos[1], a.look[2] - a.pos[2]],
      [b.look[0] - b.pos[0], b.look[1] - b.pos[1], b.look[2] - b.pos[2]]
    );
    b.w = b.hold
      ? Math.max(0.1, Math.min(d, 0.9) / 0.34)
      : Math.max(0.08, Math.min(d, 5)) + 0.3 * turn;
  }

  // the walk's own keys are laid out in the shares of the scroll their segments
  // earned above; the exit keeps its own band at the end
  const walkPts = pts.slice(0, walkEnd);
  const exitPts = pts.slice(walkEnd);
  const total = walkPts.reduce((s, q) => s + q.w, 0) || 1;
  let acc = WALK_FROM;
  keys.push({ p: acc, pos: walkPts[0].pos, look: walkPts[0].look, of: walkPts[0].of, hold: walkPts[0].hold });
  for (let i = 1; i < walkPts.length; i++) {
    acc += ((WALK_TO - WALK_FROM) * walkPts[i].w) / total;
    keys.push({ p: acc, pos: walkPts[i].pos, look: walkPts[i].look, of: walkPts[i].of, hold: walkPts[i].hold });
  }
  const exitTotal = exitPts.slice(1).reduce((s, q) => s + q.w, 0) || 1;
  let eacc = WALK_TO;
  for (let i = 1; i < exitPts.length; i++) {
    eacc += ((1 - WALK_TO) * exitPts[i].w) / exitTotal;
    keys.push({ p: eacc, pos: exitPts[i].pos, look: exitPts[i].look });
  }

  // A stop aimed at a wall half a metre away is a blank panel, whatever the
  // path did to get there. Walk the keys and, wherever the lens is looking at
  // masonry from closer than a metre, turn it to the middle of the room it is
  // standing in. Rays that leave through the room's own doorway are left
  // alone: that is the camera walking out, not staring at a wall.
  const rects = [...plan.rooms.map((r) => ({ rect: r.rect, door: r.door as string | undefined })), { rect: plan.hall, door: undefined }];
  for (let ki = 0; ki < keys.length; ki++) {
    const k = keys[ki];
    if (k.p < WALK_FROM || k.p > WALK_TO) continue;
    // a beat is the frame the viewer actually looks at: the lens is standing
    // in it, so it must not be left staring at the door it came in by
    const isHold = !!k.hold;
    let x = k.pos[0];
    let z = k.pos[2];
    const hitRect = rects.find(
      (r) => x >= r.rect.x0 && x <= r.rect.x1 && z >= r.rect.z0 && z <= r.rect.z1
    );
    if (!hitRect) continue;
    const { x0, x1, z0, z1 } = hitRect.rect;
    // a stop standing 30 cm off a wall shows nothing but wall at this lens, so
    // back the holds off it: push the standing position in towards the middle
    // of the room until there is room to see the room
    if (isHold) {
      const clear = Math.min(x - x0, x1 - x, z - z0, z1 - z);
      if (clear < 0.7) {
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        const d = Math.hypot(cx - x, cz - z);
        const push = Math.min(d, 0.7 - clear + 0.15);
        if (d > 0.01) {
          const nx = x + ((cx - x) / d) * push;
          const nz = z + ((cz - z) / d) * push;
          k.pos = [nx, k.pos[1], nz];
          x = nx;
          z = nz;
        }
      }
    }
    let dx = k.look[0] - x;
    let dz = k.look[2] - z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    let t = Infinity;
    let wall: "x0" | "x1" | "z0" | "z1" = "x0";
    if (dx > 1e-6 && (x1 - x) / dx < t) { t = (x1 - x) / dx; wall = "x1"; }
    if (dx < -1e-6 && (x0 - x) / dx < t) { t = (x0 - x) / dx; wall = "x0"; }
    if (dz > 1e-6 && (z1 - z) / dz < t) { t = (z1 - z) / dz; wall = "z1"; }
    if (dz < -1e-6 && (z0 - z) / dz < t) { t = (z0 - z) / dz; wall = "z0"; }
    if (!Number.isFinite(t) || t > 1.2) continue;
    const doorSide = hitRect.door;
    const ex = x + dx * t;
    const ez = z + dz * t;
    const midX = (x0 + x1) / 2;
    const midZ = (z0 + z1) / 2;
    const throughDoor =
      (doorSide === "front" && wall === "z1" && Math.abs(ex - midX) < 0.7) ||
      (doorSide === "back" && wall === "z0" && Math.abs(ex - midX) < 0.7) ||
      (doorSide === "left" && wall === "x0" && Math.abs(ez - midZ) < 0.7) ||
      (doorSide === "right" && wall === "x1" && Math.abs(ez - midZ) < 0.7);
    if (throughDoor && !isHold) continue;
    k.look = [midX, k.look[1], midZ];
  }

  const paced = clearWalls(keys, plan);
  // clearWalls moves points off the walls, which can stretch a segment after it
  // was weighted, so the shares are measured once more on the keys the camera
  // will actually follow: the walk keeps one walking pace end to end
  const repace = (from: number, to: number) => {
    const inside: Key[] = [];
    for (let i = 0; i < paced.length; i++) {
      if (paced[i].p > from && paced[i].p < to) inside.push(paced[i]);
    }
    let total = 0;
    const w: number[] = [];
    for (let i = 0; i < inside.length; i++) {
      const a = i === 0 ? paced[paced.findIndex((k) => k.p <= from)] : inside[i - 1];
      const b = inside[i];
      const d = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]);
      const turn = Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            ((a.look[0] - a.pos[0]) * (b.look[0] - b.pos[0]) +
              (a.look[1] - a.pos[1]) * (b.look[1] - b.pos[1]) +
              (a.look[2] - a.pos[2]) * (b.look[2] - b.pos[2])) /
              ((Math.hypot(a.look[0] - a.pos[0], a.look[1] - a.pos[1], a.look[2] - a.pos[2]) || 1) *
                (Math.hypot(b.look[0] - b.pos[0], b.look[1] - b.pos[1], b.look[2] - b.pos[2]) || 1))
          )
        )
      );
      const weight = b.hold
        ? Math.max(0.1, Math.min(d, 0.9) / 0.34)
        : Math.max(0.08, Math.min(d, 5)) + 0.3 * turn;
      w.push(weight);
      total += weight;
    }
    let acc = from;
    for (let i = 0; i < inside.length; i++) {
      acc += ((to - from) * w[i]) / (total || 1);
      inside[i].p = acc;
    }
  };
  repace(WALK_FROM, WALK_TO);
  return paced;
}

// Keep the lens off the walls along the whole move, not just at the stops: the
// path is a straight line between two keys, and in a small room that line hugs
// the wall, so the frame fills with masonry for a beat even though both keys
// are fine. Subdivide each segment, push any point closer than 0.6 m to a wall
// out towards the middle of its room, and leave the doorway crossings alone.
function clearWalls(keys: Key[], plan: Plan): Key[] {
  const rects = [
    ...plan.rooms.map((r) => ({ rect: r.rect, door: r.door as string | undefined })),
    { rect: plan.hall, door: undefined },
  ];
  const atDoor = (r: { rect: Rect; door?: string }, x: number, z: number) => {
    if (!r.door) return false;
    const { x0, x1, z0, z1 } = r.rect;
    const midX = (x0 + x1) / 2;
    const midZ = (z0 + z1) / 2;
    switch (r.door) {
      case "front":
        return Math.abs(z - z1) < 0.5 && Math.abs(x - midX) < 0.45;
      case "back":
        return Math.abs(z - z0) < 0.5 && Math.abs(x - midX) < 0.45;
      case "left":
        return Math.abs(x - x0) < 0.5 && Math.abs(z - midZ) < 0.45;
      default:
        return Math.abs(x - x1) < 0.5 && Math.abs(z - midZ) < 0.45;
    }
  };
  const fix = (pos: [number, number, number]): [number, number, number] => {
    const x = pos[0];
    const z = pos[2];
    const r = rects.find((rr) => x >= rr.rect.x0 && x <= rr.rect.x1 && z >= rr.rect.z0 && z <= rr.rect.z1);
    if (!r || atDoor(r, x, z)) return pos;
    const { x0, x1, z0, z1 } = r.rect;
    // 0.6 m off a wall is still close enough for a slatted media wall or a
    // curtain to fill half the frame at this lens. 0.9 keeps the room in it.
    // Stepping diagonally towards the middle buys only part of that back on
    // the axis that matters, so keep stepping until the clearance is real.
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    // the hall is walked wider still: the living room's window wall and its
    // curtain sit on the hall side, and at a metre the sheer fills the frame
    const want = r.door === undefined ? 1.45 : 0.9;
    let px = x;
    let pz = z;
    for (let step = 0; step < 8; step++) {
      const clear = Math.min(px - x0, x1 - px, pz - z0, z1 - pz);
      if (clear >= want) break;
      const d = Math.hypot(cx - px, cz - pz);
      if (d < 0.05) break;
      const push = Math.min(d, want - clear + 0.05);
      px += ((cx - px) / d) * push;
      pz += ((cz - pz) / d) * push;
    }
    return [px, pos[1], pz];
  };
  // and turn any frame that is looking at masonry from across the room too: a
  // wall two metres away fills the picture just as well as one at arm's length
  const aim = (pos: [number, number, number], look: [number, number, number]): [number, number, number] => {
    const x = pos[0];
    const z = pos[2];
    const r = rects.find((rr) => x >= rr.rect.x0 && x <= rr.rect.x1 && z >= rr.rect.z0 && z <= rr.rect.z1);
    // only a point that is actually in the opening keeps its aim. Exempting a
    // whole band inside the door left small rooms - the bathroom - looking at
    // their own wall through the middle of the move.
    const crossing = (rr: { rect: Rect; door?: string }): boolean => {
      if (!rr.door) return false;
      const { x0, x1, z0, z1 } = rr.rect;
      const midX = (x0 + x1) / 2;
      const midZ = (z0 + z1) / 2;
      switch (rr.door) {
        case "front":
          return Math.abs(z - z1) < 0.35 && Math.abs(x - midX) < 0.4;
        case "back":
          return Math.abs(z - z0) < 0.35 && Math.abs(x - midX) < 0.4;
        case "left":
          return Math.abs(x - x0) < 0.35 && Math.abs(z - midZ) < 0.4;
        default:
          return Math.abs(x - x1) < 0.35 && Math.abs(z - midZ) < 0.4;
      }
    };
    if (!r || crossing(r)) return look;
    const { x0, x1, z0, z1 } = r.rect;
    let dx = look[0] - x;
    let dz = look[2] - z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    let t = Infinity;
    let wall: "x0" | "x1" | "z0" | "z1" = "x0";
    if (dx > 1e-6 && (x1 - x) / dx < t) { t = (x1 - x) / dx; wall = "x1"; }
    if (dx < -1e-6 && (x0 - x) / dx < t) { t = (x0 - x) / dx; wall = "x0"; }
    if (dz > 1e-6 && (z1 - z) / dz < t) { t = (z1 - z) / dz; wall = "z1"; }
    if (dz < -1e-6 && (z0 - z) / dz < t) { t = (z0 - z) / dz; wall = "z0"; }
    if (!Number.isFinite(t) || t > 2.6) return look;
    const ex = x + dx * t;
    const ez = z + dz * t;
    const midX = (x0 + x1) / 2;
    const midZ = (z0 + z1) / 2;
    const doorSide = r.door;
    const throughDoor =
      (doorSide === "front" && wall === "z1" && Math.abs(ex - midX) < 0.7) ||
      (doorSide === "back" && wall === "z0" && Math.abs(ex - midX) < 0.7) ||
      (doorSide === "left" && wall === "x0" && Math.abs(ez - midZ) < 0.7) ||
      (doorSide === "right" && wall === "x1" && Math.abs(ez - midZ) < 0.7);
    // a ray that leaves through the opening is the camera walking out, and it
    // keeps its aim - but only while it is in the opening. Deeper inside the
    // room the same ray lands on the door itself, which is a closed white leaf
    // and reads as a blank wall, so turn it to the middle of the room.
    if (throughDoor && t < 0.45) return look;
    return [midX, look[1], midZ];
  };

  const out: Key[] = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    const inWalk = a.p >= WALK_FROM && b.p <= WALK_TO;
    if (!inWalk) {
      out.push(a);
      continue;
    }
    {
      const pp = fix(a.pos);
      out.push({ p: a.p, pos: pp, look: aim(pp, a.look) });
    }
    for (let s = 1; s < 4; s++) {
      const t = s / 4;
      const pp = fix([
        a.pos[0] + (b.pos[0] - a.pos[0]) * t,
        a.pos[1] + (b.pos[1] - a.pos[1]) * t,
        a.pos[2] + (b.pos[2] - a.pos[2]) * t,
      ]);
      out.push({
        p: a.p + (b.p - a.p) * t,
        pos: pp,
        look: aim(pp, [
          a.look[0] + (b.look[0] - a.look[0]) * t,
          a.look[1] + (b.look[1] - a.look[1]) * t,
          a.look[2] + (b.look[2] - a.look[2]) * t,
        ]),
      });
    }
  }
  out.push(keys[keys.length - 1]);
  return out;
}

const vPos = new THREE.Vector3();
const vLook = new THREE.Vector3();

// Tangents for the path, one set per key list, built once. A plain smoothstep
// between every pair of keys stops the camera dead at each key, and the walk
// has a hundred and fifty of them: the lens pulsed all the way through a flat.
// A cubic through the keys with the tangents taken from the neighbours keeps
// the speed continuous, and the tangents are clamped so the curve can never
// overshoot a key and swing the lens through a wall.
type Tangents = { pos: Float64Array; look: Float64Array };
const tangentCache = new WeakMap<Key[], Tangents>();

function tangentsFor(keys: Key[]): Tangents {
  const cached = tangentCache.get(keys);
  if (cached) return cached;
  const n = keys.length;
  const pos = new Float64Array(n * 3);
  const look = new Float64Array(n * 3);
  for (let i = 1; i < n - 1; i++) {
    const dp = keys[i + 1].p - keys[i].p;
    const dm = keys[i].p - keys[i - 1].p;
    const span = dp + dm || 1;
    for (let c = 0; c < 3; c++) {
      const slopePrev = (keys[i].pos[c] - keys[i - 1].pos[c]) / (dm || 1);
      const slopeNext = (keys[i + 1].pos[c] - keys[i].pos[c]) / (dp || 1);
      const slopeLookPrev = (keys[i].look[c] - keys[i - 1].look[c]) / (dm || 1);
      const slopeLookNext = (keys[i + 1].look[c] - keys[i].look[c]) / (dp || 1);
      const clamp = (prev: number, next: number, m: number) => {
        if (prev * next <= 0) return 0;
        const lim = 3 * Math.min(Math.abs(prev), Math.abs(next));
        return Math.sign(m) * Math.min(Math.abs(m), lim);
      };
      pos[i * 3 + c] = clamp(
        slopePrev,
        slopeNext,
        (keys[i + 1].pos[c] - keys[i - 1].pos[c]) / span
      );
      look[i * 3 + c] = clamp(
        slopeLookPrev,
        slopeLookNext,
        (keys[i + 1].look[c] - keys[i - 1].look[c]) / span
      );
    }
  }
  const t = { pos, look };
  tangentCache.set(keys, t);
  return t;
}

function sample(keys: Key[], p: number, outPos: THREE.Vector3, outLook: THREE.Vector3) {
  const t = clamp01(p);
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].p) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const dt = Math.max(0.0001, b.p - a.p);
  const s = clamp01((t - a.p) / dt);
  // hermite basis and its tangent terms
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const m = tangentsFor(keys);
  const put = (out: THREE.Vector3, p0: [number, number, number], p1: [number, number, number], arr: Float64Array) => {
    const m0 = i * 3;
    const m1 = (i + 1) * 3;
    out.set(
      h00 * p0[0] + h10 * dt * arr[m0] + h01 * p1[0] + h11 * dt * arr[m1],
      h00 * p0[1] + h10 * dt * arr[m0 + 1] + h01 * p1[1] + h11 * dt * arr[m1 + 1],
      h00 * p0[2] + h10 * dt * arr[m0 + 2] + h01 * p1[2] + h11 * dt * arr[m1 + 2]
    );
  };
  put(vPos, a.pos, b.pos, m.pos);
  put(vLook, a.look, b.look, m.look);
  outPos.copy(vPos);
  outLook.copy(vLook);
}

/* --------------------------------- world --------------------------------- */

export type World = {
  update: (p: number, time: number) => void;
  setWalkFloor: (index: number) => void;
  cameraAt: (p: number, outPos: THREE.Vector3, outLook: THREE.Vector3) => void;
  debugKeys: (floor: number) => { p: number; pos: [number, number, number]; look: [number, number, number] }[];
  dispose: () => void;
};

export function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer, lowPower: boolean): World {
  const sky = makeSky();
  scene.add(sky.mesh);

  // environment from the sky so glass reflects the sunrise
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(sky.mesh.geometry, sky.material);
  envSky.frustumCulled = false;
  envScene.add(envSky);
  const envRT = pmrem.fromScene(envScene, 0, 1, 1200);
  scene.environment = envRT.texture;
  scene.fog = new THREE.FogExp2(0x6b4a33, 0.0028);

  const hemi = new THREE.HemisphereLight(0x9dc0ea, 0x4a382c, 0.95);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffb070, 2.6);
  key.position.copy(SUN_DIR).multiplyScalar(120);
  key.castShadow = !lowPower;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -80;
  key.shadow.camera.right = 80;
  key.shadow.camera.top = 110;
  key.shadow.camera.bottom = -20;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 320;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x7f9bd8, 0.55);
  rim.position.set(-70, 40, -80);
  scene.add(rim);

  const ground = makeGround();
  scene.add(ground);

  const cars = makeCars();
  scene.add(cars.group);

  const building = makeBuilding(lowPower, scene, renderer);
  scene.add(building.group);

  const crane = makeCrane();
  scene.add(crane.root);

  scene.add(makeContext());
  scene.add(makeHorizon());

  const particles = makeParticles(lowPower ? 260 : 600);
  scene.add(particles);

  const siteLight = new THREE.PointLight(0xffc79a, 26, 60, 2);
  siteLight.position.set(16, 9, 24);
  scene.add(siteLight);

  const coreGlow = new THREE.PointLight(0xff5a1f, 5, 26, 2);
  coreGlow.position.set(0, 18, 0);
  scene.add(coreGlow);

  const update = (p: number, time: number) => {
    const build = buildFromProgress(p);
    building.setBuild(build);
    building.flushMirror();
    crane.update(build, time);
    cars.update(time);

    coreGlow.position.y = 8 + build * (FLOORS * FLOOR_H * 0.9);
    coreGlow.intensity = 4 + Math.sin(time * 1.4) * 1.1;

    sky.material.uniforms.uTime.value = time;
    particles.rotation.y = time * 0.004;
    particles.position.y = Math.sin(time * 0.1) * 1.2;
  };

  const dispose = () => {
    envRT.dispose();
    pmrem.dispose();
  };

  return {
    update,
    dispose,
    setWalkFloor: building.setWalkFloor,
    cameraAt: building.cameraAt,
    // ?dbg=1: the walk's key frames for a floor, so the path can be checked
    // against the plan's rooms instead of guessed at from screenshots
    debugKeys: (floor: number) => keysFor(planFor(floor), floor),
  };
}
