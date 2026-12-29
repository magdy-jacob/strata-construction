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

  // green areas
  const grass = mat({ color: "#2c4a2c", roughness: 1 });
  const grassDark = mat({ color: "#233c24", roughness: 1 });
  const lawns: Array<[number, number, number, number]> = [
    [-34, -22, 40, 26],
    [30, -20, 34, 22],
    [-46, 12, 26, 18],
    [46, 16, 30, 16],
  ];
  lawns.forEach(([x, z, w, d], i) => {
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(w, d), i % 2 ? grassDark : grass);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(x, 0.05, z);
    lawn.receiveShadow = true;
    group.add(lawn);
  });

  // trees
  const trunk = mat({ color: "#4a3527", roughness: 0.95 });
  const leafA = mat({ color: "#375c33", roughness: 0.9 });
  const leafB = mat({ color: "#2c4b2b", roughness: 0.9 });
  const treeSpots: Array<[number, number]> = [
    [-30, -20], [-18, -30], [-4, -26], [10, -30], [24, -22], [38, -26],
    [-42, 10], [-34, 18], [34, 14], [44, 22], [-52, 26], [56, 30],
    [-8, 12], [14, 10],
  ];
  treeSpots.forEach(([x, z], i) => {
    const g = new THREE.Group();
    const h = 3.2 + (i % 3) * 0.7;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 6), trunk);
    t.position.y = h / 2;
    t.castShadow = true;
    g.add(t);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.5 + (i % 4) * 0.2, 10, 8), i % 2 ? leafA : leafB);
    crown.position.y = h + 0.7;
    crown.scale.set(1, 0.85, 1);
    crown.castShadow = true;
    g.add(crown);
    g.position.set(x, 0, z);
    group.add(g);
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

function makeCars() {
  const group = new THREE.Group();
  const cars: Car[] = [];
  const colours = ["#c9c4bb", "#2f3a4a", "#7a2a22", "#1f2b2a", "#4a4f57", "#8f6b3a", "#1b1c22"];
  const tyre = mat({ color: "#101013", roughness: 0.9 });
  const glass = mat({ color: "#2c3d47", roughness: 0.15, metalness: 0.6 });
  const head = new THREE.MeshStandardMaterial({
    color: "#fff2d8",
    emissive: new THREE.Color("#ffe9c4"),
    emissiveIntensity: 2.4,
  });
  const tail = new THREE.MeshStandardMaterial({
    color: "#ff3a2a",
    emissive: new THREE.Color("#ff3a2a"),
    emissiveIntensity: 1.8,
  });

  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group();
    const bodyMat = mat({ color: colours[i % colours.length], roughness: 0.35, metalness: 0.55 });
    const len = 4.2 + (i % 3) * 0.35;
    box(len, 0.62, 1.85, bodyMat, 0, 0.62, 0, g);
    const cabin = box(len * 0.52, 0.55, 1.68, glass, -0.1, 1.16, 0, g);
    cabin.castShadow = false;
    box(len * 0.5, 0.14, 1.6, bodyMat, -0.1, 1.42, 0, g);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12), tyre);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(sx * (len / 2 - 0.95), 0.34, sz * 0.86);
        g.add(wheel);
      }
    }
    const hl = box(0.1, 0.16, 0.5, head, len / 2 - 0.02, 0.66, 0.55, g);
    hl.castShadow = false;
    const hl2 = box(0.1, 0.16, 0.5, head, len / 2 - 0.02, 0.66, -0.55, g);
    hl2.castShadow = false;
    const tl = box(0.1, 0.14, 0.45, tail, -len / 2 + 0.02, 0.68, 0.55, g);
    tl.castShadow = false;
    const tl2 = box(0.1, 0.14, 0.45, tail, -len / 2 + 0.02, 0.68, -0.55, g);
    tl2.castShadow = false;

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

function makeBuilding() {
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
      const wallMat = mat({ color: "#5d564c", roughness: 0.92 });
      const floorMat = mat({ color: "#584634", roughness: 0.8 });
      const rugMat = mat({ color: "#8c4a36", roughness: 1 });
      const sofaMat = mat({ color: "#2f3a3a", roughness: 0.85 });
      const cushionMat = mat({ color: "#c9bfa8", roughness: 0.9 });

      box(0.24, gy1 - 0.36, D - 0.8, wallMat, -5.6, 0.36 + (gy1 - 0.36) / 2, 0, floor);
      box(0.24, gy1 - 0.36, D - 0.8, wallMat, 5.6, 0.36 + (gy1 - 0.36) / 2, 0, floor);

      const plate = box(11.2, 0.06, D - 1.0, floorMat, 0, 0.39, 0, floor);
      plate.castShadow = false;
      const rug = box(4.4, 0.02, 3.4, rugMat, -3.0, 0.43, -3.1, floor);
      rug.castShadow = false;

      // media wall with a doorway the camera flies out through
      const wallMat2 = mat({ color: "#4a443c", roughness: 0.92 });
      box(4.9, gy1 - 0.36, 0.26, wallMat2, -3.05, 0.36 + (gy1 - 0.36) / 2, -5.6, floor);
      box(0.26, gy1 - 0.36, 0.5, wallMat2, -0.65, 0.36 + (gy1 - 0.36) / 2, -5.5, floor);

      // sofa facing the media wall
      box(2.9, 0.42, 1.0, sofaMat, -3.05, 0.66, -2.0, floor);
      box(2.9, 0.72, 0.26, sofaMat, -3.05, 0.9, -1.58, floor);
      box(0.26, 0.52, 1.0, sofaMat, -4.45, 0.78, -2.0, floor);
      box(0.26, 0.52, 1.0, sofaMat, -1.65, 0.78, -2.0, floor);
      box(0.7, 0.14, 0.7, cushionMat, -3.7, 0.94, -2.1, floor);
      box(0.7, 0.14, 0.7, cushionMat, -2.4, 0.94, -2.1, floor);

      box(1.6, 0.1, 0.85, mat({ color: "#2a2622", roughness: 0.6 }), -3.05, 0.62, -3.9, floor);
      box(0.1, 0.42, 0.1, steel, -3.65, 0.42, -4.1, floor);
      box(0.1, 0.42, 0.1, steel, -2.45, 0.42, -4.1, floor);

      box(2.9, 0.5, 0.42, mat({ color: "#241f1b", roughness: 0.7 }), -3.05, 0.62, -5.32, floor);
      const tvBody = box(2.7, 1.55, 0.09, mat({ color: "#101114", roughness: 0.45 }), -3.05, 1.86, -5.4, floor);
      tvBody.castShadow = false;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(2.5, 1.36),
        new THREE.MeshStandardMaterial({
          color: "#0a1620",
          emissive: new THREE.Color("#8fc8ec"),
          emissiveIntensity: 1.0,
        })
      );
      screen.position.set(-3.05, 1.86, -5.34);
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
      const lamp = new THREE.PointLight(0xffd9b0, 15, 18, 2);
      lamp.position.set(-2.8, FLOOR_H - 0.5, -3.2);
      floor.add(lamp);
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

function makeContext() {
  const group = new THREE.Group();

  const blocks: Array<[number, number, number, number, number]> = [
    [-112, -88, 26, 34, 22],
    [-142, 26, 30, 18, 26],
    [96, -124, 30, 40, 24],
    [124, 24, 26, 22, 26],
    [-74, 118, 30, 12, 22],
    [82, 108, 22, 26, 22],
    [-186, -146, 40, 48, 30],
    [172, -44, 24, 14, 24],
  ];

  blocks.forEach(([x, z, w, h, d], i) => {
    const tex = windowTexture();
    tex.repeat.set(Math.max(2, Math.round(w / 6)), Math.max(2, Math.round(h / 4)));
    const facade = new THREE.MeshStandardMaterial({
      color: "#2a2b31",
      roughness: 0.9,
      metalness: 0.15,
      emissive: new THREE.Color("#ffd9b0"),
      emissiveMap: tex,
      emissiveIntensity: 0.55,
    });
    const m = box(w, h, d, facade, x, h / 2, z, group);
    m.castShadow = false;
    m.receiveShadow = false;
    if (i % 4 === 0) {
      const glow = new THREE.MeshStandardMaterial({
        color: "#ff5a1f",
        emissive: new THREE.Color("#ff5a1f"),
        emissiveIntensity: 0.5,
      });
      const strip = box(0.4, h * 0.7, 0.4, glow, x + w / 2 + 0.2, h * 0.45, z, group);
      strip.castShadow = false;
    }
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

  const building = makeBuilding();
  scene.add(building.group);

  const crane = makeCrane();
  scene.add(crane.root);

  scene.add(makeContext());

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
