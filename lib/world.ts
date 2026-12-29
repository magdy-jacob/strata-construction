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

// body silhouette in the XY plane, extruded across the car's width
function carBodyGeometry(len: number, width: number, h: number) {
  const L = len / 2;
  const s = new THREE.Shape();
  s.moveTo(-L + 0.24, 0);
  s.lineTo(L - 0.3, 0);
  s.quadraticCurveTo(L, 0, L, 0.22);
  s.lineTo(L, h * 0.58);
  s.quadraticCurveTo(L, h * 0.88, L - 0.42, h * 0.92);
  s.lineTo(L * 0.34, h);
  s.lineTo(-L * 0.42, h);
  s.lineTo(-L + 0.46, h * 0.97);
  s.quadraticCurveTo(-L, h * 0.92, -L, h * 0.66);
  s.lineTo(-L, 0.24);
  s.quadraticCurveTo(-L, 0, -L + 0.24, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.2, width - 0.26),
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.1,
    bevelSegments: 3,
    curveSegments: 8,
    steps: 1,
  });
  geo.translate(0, 0, -(width - 0.26) / 2);
  geo.computeVertexNormals();
  return geo;
}

// greenhouse: slanted windscreen + rear screen, narrower than the body
function carCabinGeometry(cabinLen: number, width: number, cabinH: number) {
  const F = cabinLen * 0.5;
  const R = -cabinLen * 0.5;
  const s = new THREE.Shape();
  s.moveTo(R + 0.1, 0);
  s.lineTo(F - 0.1, 0);
  s.lineTo(F - cabinLen * 0.26, cabinH);
  s.lineTo(R + cabinLen * 0.16, cabinH);
  s.lineTo(R + 0.1, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.2, width - 0.36),
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.09,
    bevelSegments: 3,
    curveSegments: 6,
    steps: 1,
  });
  geo.translate(0, 0, -(width - 0.36) / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeCars() {
  const group = new THREE.Group();
  const cars: Car[] = [];
  const colours = ["#cfcac1", "#2f3a4a", "#8f2a22", "#1f2b2a", "#4a4f57", "#8f6b3a", "#16181f"];
  const tyre = mat({ color: "#0f0f12", roughness: 0.95 });
  const rim = mat({ color: "#b9bcc2", roughness: 0.3, metalness: 0.9, envMapIntensity: 1.4 });
  const hub = mat({ color: "#2a2c31", roughness: 0.6, metalness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({
    color: "#22323d",
    roughness: 0.08,
    metalness: 0.85,
    envMapIntensity: 2.2,
  });
  const trim = mat({ color: "#15171b", roughness: 0.55, metalness: 0.3 });
  const head = new THREE.MeshStandardMaterial({
    color: "#fff6e2",
    emissive: new THREE.Color("#ffeccb"),
    emissiveIntensity: 2.6,
    roughness: 0.25,
  });
  const tail = new THREE.MeshStandardMaterial({
    color: "#ff3a2a",
    emissive: new THREE.Color("#ff2f22"),
    emissiveIntensity: 2.2,
    roughness: 0.3,
  });
  const blobMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(),
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    toneMapped: false,
  });

  // three silhouettes so the traffic does not read as one repeated car
  const specs = [
    { len: 4.55, width: 1.86, h: 0.68, cabinLen: 2.55, cabinH: 0.62 },
    { len: 4.85, width: 1.96, h: 0.82, cabinLen: 3.0, cabinH: 0.72 },
    { len: 4.05, width: 1.8, h: 0.64, cabinLen: 2.35, cabinH: 0.6 },
  ];

  for (let i = 0; i < 9; i++) {
    const spec = specs[i % specs.length];
    const g = new THREE.Group();
    const bodyMat = mat({
      color: colours[i % colours.length],
      roughness: 0.28,
      metalness: 0.72,
      envMapIntensity: 1.5,
    });
    const { len, width, h, cabinLen, cabinH } = spec;

    // body
    const body = new THREE.Mesh(carBodyGeometry(len, width, h), bodyMat);
    body.position.y = 0.34;
    body.castShadow = true;
    body.receiveShadow = false;
    g.add(body);

    // greenhouse sits on the body, set back a touch so the hood reads long
    const cabin = new THREE.Mesh(carCabinGeometry(cabinLen, width, cabinH), glass);
    cabin.position.set(-0.12, 0.34 + h - 0.02, 0);
    cabin.castShadow = false;
    g.add(cabin);

    // body-coloured roof panel over the glass
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(cabinLen * 0.56, 0.08, width - 0.42),
      bodyMat
    );
    roof.position.set(-0.12 + cabinLen * 0.05, 0.34 + h + cabinH - 0.03, 0);
    roof.castShadow = false;
    g.add(roof);

    // pillars between the side glass, so the cabin is not one glass slab
    for (const px of [-0.12 - cabinLen * 0.28, -0.12 + cabinLen * 0.3]) {
      for (const sz of [-1, 1]) {
        const pillar = box(0.07, cabinH * 0.9, 0.06, trim, px, 0.34 + h + cabinH * 0.48, sz * (width / 2 - 0.24), g);
        pillar.castShadow = false;
      }
    }

    // wheels: tyre + rim + hub, slightly recessed into the body
    const wheelR = spec.h > 0.75 ? 0.4 : 0.35;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wx = sx * (len / 2 - wheelR - 0.34);
        const wz = sz * (width / 2 - 0.06);
        const t = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 18), tyre);
        t.rotation.x = Math.PI / 2;
        t.position.set(wx, wheelR, wz);
        t.castShadow = true;
        g.add(t);
        const r = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, 0.26, 14), rim);
        r.rotation.x = Math.PI / 2;
        r.position.set(wx, wheelR, wz);
        r.castShadow = false;
        g.add(r);
        const hb = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.24, wheelR * 0.24, 0.28, 10), hub);
        hb.rotation.x = Math.PI / 2;
        hb.position.set(wx, wheelR, wz);
        hb.castShadow = false;
        g.add(hb);
      }
    }

    // headlights: slim lenses set into the nose
    for (const sz of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.44), head);
      hl.position.set(len / 2 - 0.03, 0.34 + h * 0.62, sz * (width / 2 - 0.42));
      g.add(hl);
      // tail light bar
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.4), tail);
      tl.position.set(-len / 2 + 0.02, 0.34 + h * 0.66, sz * (width / 2 - 0.42));
      g.add(tl);
    }
    // grille + front splitter, dark, so the nose reads as a modern front end
    const grille = box(0.06, 0.16, width * 0.62, trim, len / 2 - 0.01, 0.34 + h * 0.34, 0, g);
    grille.castShadow = false;
    const splitter = box(0.16, 0.06, width * 0.78, trim, len / 2 - 0.12, 0.34, 0, g);
    splitter.castShadow = false;
    const diffuser = box(0.14, 0.07, width * 0.7, trim, -len / 2 + 0.1, 0.34, 0, g);
    diffuser.castShadow = false;

    // soft contact shadow under the car
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.12, width * 1.5), blobMat);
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
      // living room on the floor the camera flies through
      const wallMat = mat({ color: "#8d8578", roughness: 0.95 });
      const floorMat = mat({ color: "#8a6f52", roughness: 0.75 });
      const rugMat = mat({ color: "#b56a4d", roughness: 1 });
      const sofaMat = mat({ color: "#c4b7a1", roughness: 0.92 });
      const cushionMat = mat({ color: "#efe6d4", roughness: 0.95 });

      box(0.24, gy1 - 0.36, D - 0.8, wallMat, -5.6, 0.36 + (gy1 - 0.36) / 2, 0, floor);
      box(0.24, gy1 - 0.36, D - 0.8, wallMat, 5.6, 0.36 + (gy1 - 0.36) / 2, 0, floor);

      const plate = box(11.2, 0.06, D - 1.0, floorMat, 0, 0.39, 0, floor);
      plate.castShadow = false;
      const rug = box(4.4, 0.02, 3.4, rugMat, -3.0, 0.43, -3.1, floor);
      rug.castShadow = false;

      // media wall with a doorway the camera flies out through
      const wallMat2 = mat({ color: "#7b7468", roughness: 0.95 });
      box(4.9, gy1 - 0.36, 0.26, wallMat2, -3.05, 0.36 + (gy1 - 0.36) / 2, -5.6, floor);
      box(0.26, gy1 - 0.36, 0.5, wallMat2, -0.65, 0.36 + (gy1 - 0.36) / 2, -5.5, floor);

      // sofa facing the media wall (slightly angled so it reads as furniture)
      const sofa = new THREE.Group();
      sofa.position.set(-3.05, 0, -2.0);
      sofa.rotation.y = -0.22;
      floor.add(sofa);
      box(2.9, 0.42, 1.0, sofaMat, 0, 0.68, 0, sofa);
      box(2.9, 0.74, 0.26, sofaMat, 0, 0.94, 0.42, sofa);
      box(0.26, 0.54, 1.0, sofaMat, -1.45, 0.8, 0, sofa);
      box(0.26, 0.54, 1.0, sofaMat, 1.45, 0.8, 0, sofa);
      box(0.72, 0.16, 0.7, cushionMat, -0.66, 0.97, -0.08, sofa);
      box(0.72, 0.16, 0.7, cushionMat, 0.66, 0.97, -0.08, sofa);
      box(0.44, 0.44, 0.16, mat({ color: "#9c4a33", roughness: 0.95 }), -1.0, 1.0, 0.24, sofa);
      box(0.4, 0.4, 0.16, mat({ color: "#3f5a52", roughness: 0.95 }), 1.05, 1.0, 0.24, sofa);
      const legMat = mat({ color: "#2b2622", roughness: 0.6, metalness: 0.3 });
      for (const lx of [-1.22, 1.22]) {
        for (const lz of [-0.36, 0.36]) {
          box(0.08, 0.3, 0.08, legMat, lx, 0.36, lz, sofa);
        }
      }

      // floor lamp beside the sofa
      const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 1.7, 8), mat({ color: "#3a352e", roughness: 0.5, metalness: 0.5 }));
      lampPole.position.set(-4.75, 0.85, -1.35);
      floor.add(lampPole);
      const lampShade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.36, 0.34, 14, 1, true),
        new THREE.MeshStandardMaterial({
          color: "#ffe9c8",
          emissive: new THREE.Color("#ffd7a4"),
          emissiveIntensity: 1.4,
          side: THREE.DoubleSide,
        })
      );
      lampShade.position.set(-4.75, 1.82, -1.35);
      floor.add(lampShade);
      const lampLight = new THREE.PointLight(0xffd9a8, 9, 8, 2);
      lampLight.position.set(-4.75, 1.7, -1.35);
      floor.add(lampLight);

      box(1.6, 0.1, 0.85, mat({ color: "#2a2622", roughness: 0.6 }), -3.05, 0.62, -3.9, floor);
      box(0.1, 0.42, 0.1, steel, -3.65, 0.42, -4.1, floor);
      box(0.1, 0.42, 0.1, steel, -2.45, 0.42, -4.1, floor);

      box(2.9, 0.5, 0.42, mat({ color: "#3a332c", roughness: 0.7 }), -3.05, 0.62, -5.32, floor);
      const tvBody = box(2.86, 1.72, 0.1, mat({ color: "#0d0e11", roughness: 0.35, metalness: 0.5 }), -3.05, 1.9, -5.4, floor);
      tvBody.castShadow = false;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(2.62, 1.5),
        new THREE.MeshBasicMaterial({ map: tvTexture(), toneMapped: false })
      );
      screen.position.set(-3.05, 1.9, -5.33);
      floor.add(screen);

      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.44, 10), mat({ color: "#8a8072", roughness: 0.9 }));
      pot.position.set(3.9, 0.6, -5.6);
      floor.add(pot);
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), mat({ color: "#2f5732", roughness: 0.9 }));
      leaves.position.set(3.9, 1.22, -5.6);
      leaves.scale.set(1, 1.15, 1);
      floor.add(leaves);

      // ceiling light
      const panel = box(3.2, 0.04, 1.2, new THREE.MeshStandardMaterial({
        color: "#fff0d8",
        emissive: new THREE.Color("#ffd7a8"),
        emissiveIntensity: 1.2,
      }), -3.0, FLOOR_H - 0.12, -3.0, floor);
      panel.castShadow = false;
      const lamp = new THREE.PointLight(0xffe3bd, 26, 22, 2);
      lamp.position.set(-2.9, FLOOR_H - 0.55, -3.0);
      floor.add(lamp);

      const daylight = new THREE.PointLight(0xd6e8ff, 22, 20, 2);
      daylight.position.set(0.4, 1.9, 4.2);
      floor.add(daylight);

      const tvGlow = new THREE.PointLight(0x9fd2f5, 10, 9, 2);
      tvGlow.position.set(-3.05, 1.9, -4.6);
      floor.add(tvGlow);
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
  { p: 0.7, pos: [8, 28.4, 22], look: [0, 27.2, 0] },
  { p: 0.76, pos: [1.6, 27.2, 11], look: [0, 27.2, -6] },
  { p: 0.82, pos: [0, 27.2, 3.4], look: [0, 27.2, -10] },
  { p: 0.87, pos: [0, 27.3, -6.4], look: [0, 27.4, -26] },
  { p: 0.93, pos: [-42, 50, -60], look: [0, 27, 0] },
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
