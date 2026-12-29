import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildFromProgress } from "./store";

export const FLOORS = 20;
export const FLOOR_H = 3.2;
export const W = 14;
export const D = 14;
const MAST_H = 72;
const CRANE_POS = new THREE.Vector3(-12.5, 0, -10.5);
const PORTAL_FLOOR = 8;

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
        vec3 horizon = vec3(1.02, 0.58, 0.34);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, zenith, smoothstep(0.16, 0.78, h));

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
  const grass = mat({ color: "#33502f", roughness: 1 });
  const grassDark = mat({ color: "#27411f", roughness: 1 });
  const paving = mat({ color: "#8d8779", roughness: 0.92 });
  const hedgeMat = mat({ color: "#2b4426", roughness: 1 });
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
      g.position.set(x, 0, ROAD_Z + side * (ROAD_W / 2 + 2.4));
      group.add(g);
    }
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

const FIT = {
  wall: "#b9b1a2",
  wallAlt: "#a9a294",
  wood: "#8a6a45",
  woodDark: "#6f5236",
  fabric: "#5f6b6b",
  fabricAlt: "#8d7f6d",
  linen: "#e6ded0",
  metal: "#8b9098",
  dark: "#2f2c29",
  stone: "#c8c2b6",
  green: "#3d5a3a",
  accent: "#b06a4a",
};

// one quadrant of a floor: living, bedroom, kitchen or dining
function fitRoom(
  kind: "living" | "bedroom" | "kitchen" | "dining",
  out: GeoBag,
  emis: GeoBag,
  cx: number,
  cz: number,
  sx: number,
  sz: number,
  full: boolean
) {
  if (kind === "living") {
    bx(out, 2.3, 0.4, 0.95, cx, 0.62, cz + sz * 0.85, FIT.fabric);
    bx(out, 2.3, 0.62, 0.24, cx, 0.86, cz + sz * 1.28, FIT.fabric);
    bx(out, 0.24, 0.52, 0.95, cx - 1.15, 0.8, cz + sz * 0.85, FIT.fabric);
    bx(out, 0.24, 0.52, 0.95, cx + 1.15, 0.8, cz + sz * 0.85, FIT.fabric);
    if (full) {
      bx(out, 0.62, 0.14, 0.62, cx - 0.55, 0.89, cz + sz * 0.85, FIT.linen);
      bx(out, 0.62, 0.14, 0.62, cx + 0.55, 0.89, cz + sz * 0.85, FIT.linen);
      bx(out, 1.15, 0.06, 0.65, cx, 0.56, cz - sz * 0.25, FIT.woodDark);
      bx(out, 2.5, 0.02, 1.9, cx, 0.45, cz + sz * 0.2, FIT.accent);
      bx(out, 0.5, 0.5, 0.16, cx - 0.7, 0.85, cz + sz * 0.6, FIT.accent);
    }
    // media wall on the partition side, screen faces the sofa
    bx(out, 1.5, 0.85, 0.06, cx, 1.42, cz - sz * 1.3, FIT.dark);
    const screen = new THREE.PlaneGeometry(1.36, 0.72);
    screen.translate(cx, 1.42, cz - sz * 1.26);
    if (sz > 0) screen.rotateY(Math.PI);
    emis.push(screen);
    bx(out, 1.1, 0.06, 0.35, cx, 0.72, cz - sz * 1.28, FIT.woodDark);
  }

  if (kind === "bedroom") {
    bx(out, 1.6, 0.3, 1.95, cx, 0.54, cz, FIT.woodDark);
    bx(out, 1.5, 0.18, 1.88, cx, 0.77, cz, FIT.linen);
    bx(out, 1.52, 0.12, 1.15, cx, 0.87, cz + sz * 0.34, FIT.accent);
    bx(out, 1.7, 0.85, 0.1, cx, 0.82, cz - sz * 1.02, FIT.wood);
    bx(out, 0.52, 0.14, 0.3, cx - 0.34, 0.92, cz - sz * 0.72, FIT.stone);
    bx(out, 0.52, 0.14, 0.3, cx + 0.34, 0.92, cz - sz * 0.72, FIT.stone);
    if (full) {
      bx(out, 0.44, 0.46, 0.4, cx - 1.08, 0.62, cz - sz * 0.95, FIT.wood);
      bx(out, 0.44, 0.46, 0.4, cx + 1.08, 0.62, cz - sz * 0.95, FIT.wood);
      bx(out, 1.3, 2.05, 0.55, cx + sx * 1.55, 1.42, cz + sz * 0.5, FIT.wood);
      bx(out, 0.9, 0.02, 0.7, cx - 0.6, 0.45, cz + sz * 0.9, FIT.fabricAlt);
    }
  }

  if (kind === "kitchen") {
    bx(out, 2.9, 0.86, 0.62, cx, 0.83, cz + sz * 1.42, FIT.stone);
    bx(out, 2.9, 0.5, 0.34, cx, 2.06, cz + sz * 1.56, FIT.wood);
    bx(out, 0.72, 1.85, 0.68, cx - sx * 1.55, 1.32, cz + sz * 1.4, FIT.metal);
    if (full) {
      bx(out, 1.5, 0.86, 0.75, cx, 0.83, cz - sz * 0.5, FIT.wood);
      bx(out, 0.5, 0.06, 0.42, cx - 0.35, 0.9, cz + sz * 1.42, FIT.dark);
      bx(out, 0.36, 0.02, 0.5, cx + 0.9, 0.5, cz + sz * 0.2, FIT.dark);
    }
  }

  if (kind === "dining") {
    bx(out, 1.45, 0.07, 0.9, cx, 0.76, cz, FIT.wood);
    for (const dx of [-0.6, 0.6]) {
      for (const dz of [-0.33, 0.33]) {
        bx(out, 0.08, 0.74, 0.08, cx + dx, 0.4, cz + dz, FIT.woodDark);
      }
    }
    const chairs: Array<[number, number]> = [
      [0, -0.72], [0, 0.72], [-0.95, 0], [0.95, 0],
    ];
    for (const [dx, dz] of chairs) {
      bx(out, 0.42, 0.06, 0.42, cx + dx, 0.45, cz + dz, FIT.fabricAlt);
      bx(out, 0.42, 0.42, 0.06, cx + dx, 0.68, cz + dz + Math.sign(dz) * 0.18, FIT.fabricAlt);
    }
    if (full) {
      bx(out, 1.2, 0.8, 0.4, cx + sx * 1.6, 0.8, cz - sz * 0.4, FIT.wood);
      bx(out, 0.34, 0.42, 0.34, cx, 0.98, cz, FIT.green);
    }
  }
}

// Furnish one level: plate, four rooms around the core, merged into a single
// vertex-coloured mesh plus one emissive mesh.
function fitFloor(floor: THREE.Group, index: number, full: boolean) {
  const solid: GeoBag = [];
  const emis: GeoBag = [];
  const plate = ["#7d6244", "#6f5a45", "#7a5f48", "#6b5844"][index % 4];
  bx(solid, 12.6, 0.07, 12.6, 0, 0.4, 0, plate);

  const wallH = FLOOR_H - 0.5;
  const wallY = 0.42 + wallH / 2;
  const wall = index % 2 ? FIT.wall : FIT.wallAlt;
  // partitions running out from the core, with a doorway in each
  for (const sx of [-1, 1]) {
    bx(solid, 4.0, wallH, 0.16, sx * 3.75, wallY, 0, wall);
    bx(solid, 0.16, wallH, 0.9, sx * 1.75, wallY, 0, wall);
  }
  for (const sz of [-1, 1]) {
    bx(solid, 0.16, wallH, 4.0, 0, wallY, sz * 3.75, wall);
    bx(solid, 0.9, wallH, 0.16, 0, wallY, sz * 1.75, wall);
  }

  const kinds: Array<"living" | "bedroom" | "kitchen" | "dining"> = [
    "living", "bedroom", "kitchen", "dining",
  ];
  const order = [0, 1, 2, 3].map((k) => kinds[(k + index) % 4]);
  const spots: Array<[number, number, number, number]> = [
    [-1, -1, -3.4, -3.3],
    [1, -1, 3.4, -3.3],
    [-1, 1, -3.4, 3.3],
    [1, 1, 3.4, 3.3],
  ];
  spots.forEach(([sx, sz, cx, cz], k) => {
    fitRoom(order[k], solid, emis, cx, cz, sx, sz, full);
    // ceiling light per room
    const panel = new THREE.PlaneGeometry(1.2, 0.6);
    panel.rotateX(Math.PI / 2);
    panel.translate(cx, FLOOR_H - 0.16, cz);
    emis.push(panel);
  });

  const body = new THREE.Mesh(
    mergeGeometries(solid),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.5,
      emissive: new THREE.Color("#4a3c2c"),
      emissiveIntensity: 0.85,
    })
  );
  body.castShadow = false;
  body.receiveShadow = false;
  floor.add(body);

  const glow = new THREE.Mesh(
    mergeGeometries(emis),
    new THREE.MeshStandardMaterial({
      color: "#ffe8c8",
      emissive: new THREE.Color("#ffd6a2"),
      emissiveIntensity: 1.9,
      side: THREE.DoubleSide,
      roughness: 0.5,
    })
  );
  glow.castShadow = false;
  floor.add(glow);
}

// The floor the camera walks through: a real apartment with a hall, a living
// room, a bedroom and a kitchen, joined by doorways, open at the front where
// the camera enters and open at the back where it leaves.
function fitPortalFloor(floor: THREE.Group, lowPower: boolean) {
  const solid: GeoBag = [];
  const emis: GeoBag = [];
  const wallY = (FLOOR_H - 0.5) / 2 + 0.42;
  const wallH = FLOOR_H - 0.5;
  const wallC = "#cfc6b6";
  const wallWarm = "#c3b7a4";

  // floor plate
  bx(solid, 12.6, 0.07, 12.6, 0, 0.4, 0, "#8a6f52");

  // hall walls, with a doorway into each rear room
  for (const sx of [-1, 1]) {
    bx(solid, 0.18, wallH, 4.0, sx * 1.8, wallY, 4.2, wallC);
    bx(solid, 0.18, wallH, 2.2, sx * 1.8, wallY, -2.0, wallC);
    bx(solid, 0.18, wallH, 1.0, sx * 1.8, wallY, -5.6, wallC);
  }
  // back wall with the exit doorway at its centre
  for (const sx of [-1, 1]) {
    bx(solid, 4.2, wallH, 0.18, sx * 3.4, wallY, -6.2, wallC);
  }
  // partition between the living room and the bedroom
  bx(solid, 2.5, wallH, 0.18, -4.85, wallY, -3.6, wallWarm);

  // skirting boards and pictures so no wall reads as a blank panel
  bx(solid, 2.5, 0.14, 0.07, -4.85, 0.47, -3.48, "#efe9dd");
  for (const sx of [-1, 1]) {
    bx(solid, 0.07, 0.14, 3.9, sx * 1.88, 0.47, 4.2, "#efe9dd");
    bx(solid, 0.07, 0.14, 2.1, sx * 1.88, 0.47, -2.0, "#efe9dd");
    bx(solid, 0.07, 0.14, 0.9, sx * 1.88, 0.47, -5.6, "#efe9dd");
  }
  bx(solid, 1.35, 0.95, 0.05, -4.6, 1.95, -3.49, "#2f2c29");
  bx(solid, 1.2, 0.8, 0.04, -4.6, 1.95, -3.46, "#d9cdb8");
  bx(solid, 1.15, 0.75, 0.05, -3.6, 1.95, -6.09, "#2f2c29");
  bx(solid, 1.0, 0.6, 0.04, -3.6, 1.95, -6.06, "#c8b8a0");
  bx(solid, 0.05, 0.85, 1.1, -6.02, 1.95, -4.9, "#2f2c29");
  bx(solid, 0.04, 0.7, 0.95, -5.99, 1.95, -4.9, "#d9cdb8");

  // living room (left, front): sofa facing a media wall, rug, table
  bx(solid, 2.6, 0.4, 0.95, -3.2, 0.62, -1.9, "#5f6b6b");
  bx(solid, 2.6, 0.6, 0.22, -3.2, 0.86, -1.52, "#5f6b6b");
  bx(solid, 0.24, 0.5, 0.95, -4.45, 0.8, -1.9, "#5f6b6b");
  bx(solid, 0.24, 0.5, 0.95, -1.95, 0.8, -1.9, "#5f6b6b");
  bx(solid, 0.6, 0.14, 0.6, -3.7, 0.89, -1.9, "#efe6d4");
  bx(solid, 0.6, 0.14, 0.6, -2.7, 0.89, -1.9, "#efe6d4");
  bx(solid, 1.2, 0.06, 0.7, -3.2, 0.56, -2.9, "#6f5236");
  bx(solid, 2.6, 0.02, 1.6, -3.2, 0.45, -2.1, "#b06a4a");
  bx(solid, 0.22, 1.9, 2.2, -6.1, 1.35, -2.0, "#6f5236");
  bx(solid, 0.1, 1.5, 2.4, -6.05, 1.9, -2.0, "#12161a");
  const tv = new THREE.PlaneGeometry(2.2, 1.25);
  tv.rotateY(Math.PI / 2);
  tv.translate(-5.98, 1.9, -2.0);
  const tvGeo = tv;

  // bedroom (left, rear): bed, wardrobe, nightstand
  bx(solid, 1.6, 0.3, 1.95, -3.6, 0.54, -4.9, "#6f5236");
  bx(solid, 1.5, 0.18, 1.88, -3.6, 0.77, -4.9, "#e6ded0");
  bx(solid, 1.52, 0.12, 1.1, -3.6, 0.87, -4.55, "#b06a4a");
  bx(solid, 1.7, 0.85, 0.1, -3.6, 0.82, -5.95, "#8a6a45");
  bx(solid, 0.52, 0.14, 0.3, -3.95, 0.92, -5.6, "#c8c2b6");
  bx(solid, 0.52, 0.14, 0.3, -3.25, 0.92, -5.6, "#c8c2b6");
  bx(solid, 1.2, 2.0, 0.55, -5.5, 1.4, -4.4, "#8a6a45");

  // kitchen (right): run along the back wall, island in the middle, hood above
  bx(solid, 2.9, 0.82, 0.66, 3.95, 0.81, -5.86, "#c9c3b6");
  bx(solid, 3.0, 0.06, 0.74, 3.95, 1.25, -5.84, "#d8d2c4");
  for (const dx of [-0.95, -0.32, 0.32, 0.95]) {
    bx(solid, 0.02, 0.74, 0.03, 3.95 + dx, 0.8, -5.52, "#8f887c");
  }
  bx(solid, 2.9, 0.02, 0.03, 3.95, 1.02, -5.52, "#8f887c");
  bx(solid, 2.9, 0.6, 0.04, 3.95, 1.58, -6.14, "#dfd7c8");
  bx(solid, 2.9, 0.62, 0.36, 3.95, 2.14, -6.02, "#8a6a45");
  for (const dx of [-0.95, 0, 0.95]) {
    bx(solid, 0.02, 0.58, 0.03, 3.95 + dx, 2.14, -5.83, "#6f5236");
  }
  bx(solid, 0.62, 0.02, 0.5, 3.95, 1.29, -5.84, "#1b1e22");
  bx(solid, 0.72, 1.9, 0.72, 5.6, 1.35, -5.8, "#9aa0a8");
  bx(solid, 1.7, 0.84, 0.9, 3.6, 0.82, -3.1, "#8a6a45");
  bx(solid, 1.84, 0.06, 1.02, 3.6, 1.27, -3.1, "#d8d2c4");
  for (const dx of [-0.56, 0, 0.56]) {
    bx(solid, 0.02, 0.76, 0.03, 3.6 + dx, 0.8, -2.63, "#6f5236");
  }
  bx(solid, 0.86, 0.16, 0.62, 3.6, 2.28, -3.1, "#8d9298");
  bx(solid, 0.34, 0.6, 0.34, 3.6, 2.68, -3.1, "#8d9298");
  for (const dx of [-0.42, 0.42]) {
    bx(solid, 0.36, 0.06, 0.36, 3.6 + dx, 0.86, -2.3, "#8d7f6d");
    bx(solid, 0.07, 0.42, 0.07, 3.6 + dx, 0.62, -2.3, "#6f5236");
  }

  // hall: console, rug, coat rail
  bx(solid, 1.5, 0.08, 0.4, 0, 0.78, 4.4, "#8a6a45");
  bx(solid, 0.1, 0.76, 0.1, -0.6, 0.42, 4.4, "#6f5236");
  bx(solid, 0.1, 0.76, 0.1, 0.6, 0.42, 4.4, "#6f5236");
  bx(solid, 2.0, 0.02, 3.0, 0, 0.45, 2.6, "#8d7f6d");
  bx(solid, 0.06, 0.06, 1.6, 1.72, 1.9, 3.4, "#2f2c29");

  // ceiling lights in each space
  for (const [x, z] of [[0, 3.2], [-3.2, -2.0], [-3.6, -4.9], [4.0, -3.4]] as Array<[number, number]>) {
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
  floor.add(body);

  const screen = new THREE.Mesh(
    tv,
    new THREE.MeshStandardMaterial({
      color: "#0e141a",
      emissive: new THREE.Color("#2b4a5e"),
      emissiveIntensity: 0.5,
      roughness: 0.32,
      metalness: 0.25,
      side: THREE.DoubleSide,
    })
  );
  floor.add(screen);

  const glow = new THREE.Mesh(
    mergeGeometries(emis),
    new THREE.MeshStandardMaterial({
      color: "#ffe8c8",
      emissive: new THREE.Color("#ffd6a2"),
      emissiveIntensity: 1.7,
      side: THREE.DoubleSide,
      roughness: 0.5,
    })
  );
  glow.castShadow = false;
  floor.add(glow);

  if (!lowPower) {
    const warm = new THREE.PointLight(0xffe0bb, 26, 16, 2);
    warm.position.set(-3.2, FLOOR_H - 0.6, -2.4);
    floor.add(warm);
    const hall = new THREE.PointLight(0xffe6c8, 18, 14, 2);
    hall.position.set(0, FLOOR_H - 0.6, 2.8);
    floor.add(hall);
    const kitchen = new THREE.PointLight(0xffe8cc, 11, 11, 2);
    kitchen.position.set(3.9, FLOOR_H - 0.5, -3.2);
    floor.add(kitchen);
  }
}

function makeBuilding(lowPower: boolean) {
  const group = new THREE.Group();

  const concrete = mat({ color: "#9a958c", roughness: 0.9, metalness: 0.05, envMapIntensity: 0.6 });
  const concreteDark = mat({ color: "#3c3d42", roughness: 0.85, metalness: 0.1, envMapIntensity: 0.5 });
  const spandrel = mat({ color: "#2b2e33", roughness: 0.42, metalness: 0.65, envMapIntensity: 1.2 });
  const mullion = mat({ color: "#22262b", roughness: 0.35, metalness: 0.8, envMapIntensity: 1.4 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#7fa3b8",
    roughness: 0.05,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    envMapIntensity: 2.2,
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

    // core
    if (i !== PORTAL_FLOOR) {
      box(3.2, FLOOR_H, 3.2, concreteDark, 0, FLOOR_H / 2, 0, floor);
      const coreLight = box(0.12, FLOOR_H * 0.7, 0.12, ember, 1.72, FLOOR_H / 2, 1.72, floor);
      coreLight.castShadow = false;
    }

    const gy0 = 0.36 + bandH;
    const gy1 = FLOOR_H - 0.04;
    const openFront = i === PORTAL_FLOOR;
    addFacade(floor, 0, 1, gy0, gy1, openFront);
    addFacade(floor, 0, -1, gy0, gy1, openFront);
    addFacade(floor, 1, 1, gy0, gy1, false);
    addFacade(floor, 1, -1, gy0, gy1, false);

    if (i === PORTAL_FLOOR) {
      fitPortalFloor(floor, lowPower);
    }

    if (i !== PORTAL_FLOOR) {
      const full = !lowPower && i >= 6 && i <= 10;
      fitFloor(floor, i, full);
    }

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

  return { group, setBuild, glass, ember };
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

type Key = { p: number; pos: [number, number, number]; look: [number, number, number] };

const KEYS: Key[] = [
  { p: 0.0, pos: [78, 44, 96], look: [0, 32, 0] },
  { p: 0.12, pos: [74, 40, 88], look: [0, 31, 0] },
  { p: 0.22, pos: [80, 32, 82], look: [0, 27, 0] },
  { p: 0.34, pos: [104, 36, 78], look: [0, 29, 0] },
  { p: 0.46, pos: [86, 48, 66], look: [0, 34, 0] },
  { p: 0.55, pos: [-96, 54, 82], look: [0, 34, 0] },
  { p: 0.64, pos: [-58, 40, 58], look: [0, 30, 0] },
  { p: 0.7, pos: [8, 28.6, 22], look: [0, 27.0, 4] },
  { p: 0.735, pos: [1.2, 27.35, 11], look: [0, 27.2, 2] },
  { p: 0.765, pos: [0, 27.3, 3.2], look: [0, 27.2, -2] },
  { p: 0.795, pos: [-1.2, 27.45, 1.2], look: [-4.6, 26.9, -1.4] },
  { p: 0.83, pos: [-2.4, 27.45, 2.4], look: [-4.6, 26.8, -2.4] },
  { p: 0.862, pos: [-2.3, 27.45, -3.9], look: [-4.6, 26.85, -5.3] },
  { p: 0.888, pos: [-0.6, 27.4, -3.6], look: [4.4, 26.9, -3.9] },
  { p: 0.912, pos: [2.1, 27.55, 0.4], look: [4.0, 26.85, -4.6] },
  { p: 0.938, pos: [0.3, 27.45, -4.4], look: [0.1, 27.5, -26] },
  { p: 0.965, pos: [-42, 50, -60], look: [0, 27, 0] },
  { p: 1.0, pos: [-62, 66, -78], look: [0, 22, 0] },
];

const vPos = new THREE.Vector3();
const vLook = new THREE.Vector3();

export function cameraAt(p: number, outPos: THREE.Vector3, outLook: THREE.Vector3) {
  const t = clamp01(p);
  let i = 0;
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].p) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const raw = clamp01((t - a.p) / Math.max(0.0001, b.p - a.p));
  const e = smooth(0, 1, raw);
  vPos.set(
    a.pos[0] + (b.pos[0] - a.pos[0]) * e,
    a.pos[1] + (b.pos[1] - a.pos[1]) * e,
    a.pos[2] + (b.pos[2] - a.pos[2]) * e
  );
  vLook.set(
    a.look[0] + (b.look[0] - a.look[0]) * e,
    a.look[1] + (b.look[1] - a.look[1]) * e,
    a.look[2] + (b.look[2] - a.look[2]) * e
  );
  outPos.copy(vPos);
  outLook.copy(vLook);
}

/* --------------------------------- world --------------------------------- */

export type World = {
  update: (p: number, time: number) => void;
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
  scene.fog = new THREE.FogExp2(0x3d2a22, 0.0021);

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

  const building = makeBuilding(lowPower);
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

  return { update, dispose };
}
