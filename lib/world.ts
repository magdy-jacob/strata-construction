import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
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

function makeSky() {
  const geo = new THREE.SphereGeometry(420, 32, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color("#05060a") },
      uMid: { value: new THREE.Color("#0c1018") },
      uHorizon: { value: new THREE.Color("#3a1d10") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon;
      varying vec3 vPos;
      void main() {
        vec3 dir = normalize(vPos);
        float h = dir.y;
        vec3 c = mix(uHorizon, uMid, smoothstep(-0.02, 0.22, h));
        c = mix(c, uTop, smoothstep(0.18, 0.9, h));
        float glow = pow(max(0.0, 1.0 - length(dir.xz - vec2(0.65, 0.35))), 4.0);
        c += vec3(0.35, 0.12, 0.03) * glow * smoothstep(0.25, -0.05, h);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

/* --------------------------------- ground -------------------------------- */

function makeGround() {
  const group = new THREE.Group();

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uFog: { value: new THREE.Color("#0a0a0d") },
      uAccent: { value: new THREE.Color("#ff5a1f") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFog; uniform vec3 uAccent;
      varying vec3 vWorld;
      void main() {
        vec2 coord = vWorld.xz / 4.0;
        vec2 g = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
        float line = min(g.x, g.y);
        float grid = 1.0 - min(line, 1.0);

        float dist = length(vWorld.xz);
        float fade = 1.0 - smoothstep(26.0, 165.0, dist);

        float pool = exp(-dist * dist / 900.0);

        vec3 base = vec3(0.028, 0.028, 0.034);
        base += uAccent * pool * 0.09;
        base += vec3(0.055, 0.052, 0.05) * grid * (0.2 + 0.8 * pool);

        float alpha = (0.55 + 0.45 * grid) * fade;
        vec3 color = mix(uFog, base, fade);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });

  const plane = new THREE.Mesh(new THREE.PlaneGeometry(520, 520, 1, 1), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.02;
  group.add(plane);

  // wet asphalt slab under the tower
  const asphalt = new THREE.Mesh(
    new THREE.CircleGeometry(26, 64),
    new THREE.MeshStandardMaterial({ color: "#0b0c0f", roughness: 0.62, metalness: 0.22 })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.y = 0;
  asphalt.receiveShadow = true;
  group.add(asphalt);

  return group;
}

/* -------------------------------- building ------------------------------- */

function makeBuilding() {
  const group = new THREE.Group();

  const concrete = mat({ color: "#6e6960", roughness: 0.94, metalness: 0.04, envMapIntensity: 0.35 });
  const concreteDark = mat({ color: "#2b2c31", roughness: 0.88, metalness: 0.08, envMapIntensity: 0.3 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#16232b",
    roughness: 0.09,
    metalness: 0.1,
    transmission: 0,
    transparent: true,
    opacity: 0.3,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
  });
  const steel = mat({ color: "#8d9298", roughness: 0.45, metalness: 0.8 });
  const ember = new THREE.MeshStandardMaterial({
    color: "#ff5a1f",
    emissive: new THREE.Color("#ff5a1f"),
    emissiveIntensity: 0.5,
    roughness: 0.6,
  });

  const floors: THREE.Group[] = [];

  for (let i = 0; i < FLOORS; i++) {
    const floor = new THREE.Group();
    floor.position.y = i * FLOOR_H;

    // slab
    box(W, 0.36, D, concrete, 0, 0.18, 0, floor);
    // slab edge light
    const edge = box(W + 0.05, 0.035, D + 0.05, ember, 0, 0.36, 0, floor);
    edge.castShadow = false;
    edge.receiveShadow = false;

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

    // glass facade: four sides, inset
    const gh = FLOOR_H - 0.36;
    const sides: Array<[number, number, number, number]> = [
      [0, 0.36 + gh / 2, D / 2 - 0.18, 0],
      [0, 0.36 + gh / 2, -D / 2 + 0.18, 0],
      [W / 2 - 0.18, 0.36 + gh / 2, 0, 1],
      [-W / 2 + 0.18, 0.36 + gh / 2, 0, 1],
    ];
    sides.forEach(([x, y, z, axis], idx) => {
      const skipPortal =
        i === PORTAL_FLOOR && ((idx === 0 && z > 0) || (idx === 1 && z < 0));
      if (skipPortal) return;
      const g = new THREE.Mesh(
        axis === 0
          ? new THREE.PlaneGeometry(W - 0.4, gh)
          : new THREE.PlaneGeometry(D - 0.4, gh),
        glass
      );
      g.position.set(x, y, z);
      if (axis === 1) g.rotation.y = Math.PI / 2;
      floor.add(g);
    });

    // interior fit-out on the portal floor (the camera flies through it)
    if (i === PORTAL_FLOOR) {
      const wall = mat({ color: "#5a544c", roughness: 0.9 });
      box(0.24, gh, D - 0.8, wall, -5.6, 0.36 + gh / 2, 0, floor);
      box(0.24, gh, D - 0.8, wall, 5.6, 0.36 + gh / 2, 0, floor);
      // long table + benches
      box(7.6, 0.12, 1.6, mat({ color: "#1c1c20", roughness: 0.7 }), 0, 1.1, -2.2, floor);
      box(0.14, 1.05, 0.14, steel, -3.4, 0.55, -2.2, floor);
      box(0.14, 1.05, 0.14, steel, 3.4, 0.55, -2.2, floor);
      box(7.6, 0.1, 0.5, mat({ color: "#33333a", roughness: 0.7 }), 0, 0.62, -1.2, floor);
      box(7.6, 0.1, 0.5, mat({ color: "#33333a", roughness: 0.7 }), 0, 0.62, -3.2, floor);
      const strip = box(9, 0.04, 0.08, ember, 0, 0.4, -6.2, floor);
      strip.castShadow = false;
      const ceilingLight = new THREE.PointLight(0xffb27a, 1.6, 16, 2);
      ceilingLight.position.set(0, FLOOR_H - 0.5, -1.5);
      floor.add(ceilingLight);
    }

    floors.push(floor);
    group.add(floor);
  }

  // roof
  const roof = new THREE.Group();
  roof.position.y = FLOORS * FLOOR_H;
  box(W, 0.4, D, concrete, 0, 0.2, 0, roof);
  const parapet = mat({ color: "#7d786f", roughness: 0.9 });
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

  // crane-side hoarding / site fence hint
  const fenceMat = mat({ color: "#20242a", roughness: 0.8, metalness: 0.2 });
  for (let i = 0; i < 14; i++) {
    box(0.1, 1.6, 0.1, fenceMat, -18 + i * 2.4, 0.8, 13.5, group);
  }

  const setBuild = (build: number) => {
    floors.forEach((floor, i) => {
      const total = floors.length;
      const local = clamp01((build - (i / total) * 0.8) / 0.2);
      const e = easeOut(local);
      const baseY = i * FLOOR_H;
      floor.position.y = baseY + (1 - e) * 18;
      floor.scale.setScalar(0.82 + 0.18 * e);
      floor.visible = local > 0.001;
      const o = 0.15 + 0.85 * e;
      floor.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
          const m = mesh.material as THREE.MeshStandardMaterial;
          if (m.userData.baseOpacity === undefined) {
            m.userData.baseOpacity = m.transparent ? m.opacity : 1;
            m.userData.transparent = m.transparent;
            if (m.opacity < 1) m.userData.baseOpacity = m.opacity;
          }
        }
      });
      const glassOpacity = 0.26 * o;
      glass.opacity = glassOpacity;
      void o;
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

  // mast lattice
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
    // one diagonal per level on the front face
    const len = Math.hypot(mw, step);
    const diag = new THREE.BoxGeometry(0.08, len, 0.08);
    diag.rotateZ(Math.atan2(mw, step) * (y / step % 2 === 0 ? 1 : -1));
    diag.translate(0, y - step / 2, mw / 2);
    braceGeos.push(diag);
  }
  const mastGeo = mergeGeometries([...posts, ...braceGeos]);
  const mast = new THREE.Mesh(mastGeo, steel);
  mast.castShadow = true;
  root.add(mast);

  // base
  box(3.2, 0.8, 3.2, dark, 0, 0.4, 0, root);

  // slewing group at top
  const slew = new THREE.Group();
  slew.position.y = MAST_H;
  root.add(slew);

  const jibLen = 34;
  const counterLen = 12;

  // jib: two bottom chords + top chord + web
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

  // counterweight + cab
  box(2.6, 1.6, 2.6, dark, -counterLen + 1.6, -0.9, 0, slew);
  const cab = box(2.2, 2.0, 2.0, mat({ color: "#2c2f35", roughness: 0.5, metalness: 0.3 }), -1.4, -1.5, 1.4, slew);
  cab.castShadow = true;

  // trolley + hook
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

  // hanging load
  const load = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.4, 4.2),
    mat({ color: "#9c968b", roughness: 0.9 })
  );
  load.castShadow = true;
  slew.add(load);

  // aviation light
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

  const hookWorldY = (localY: number) => MAST_H + localY;

  const update = (build: number, time: number) => {
    slew.rotation.y = -1.05 + build * 1.55 + Math.sin(time * 0.09) * 0.07;

    const topY = 0.5 + build * (FLOORS * FLOOR_H + 2);
    const desiredHookY = Math.min(MAST_H - 2, topY + 5.5 + Math.sin(time * 0.6) * 0.5);
    const localHookY = desiredHookY - MAST_H;

    const tx = 9 + Math.sin(build * Math.PI * 1.6) * 5.5;
    trolley.position.x = tx;
    cable.position.set(tx, -0.05, 0);
    const cableLen = Math.max(1, -localHookY);
    cable.scale.y = cableLen;
    hookBlock.position.set(tx, localHookY, 0);
    load.position.set(tx, localHookY - 0.75, 0);

    const showLoad = build > 0.02 && build < 0.97;
    load.visible = showLoad;
    hookBlock.visible = true;
    void hookWorldY;

    const blink = Math.sin(time * 2.2) > 0.6 ? 3 : 0.4;
    (beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = blink;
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
        const r = Math.random();
        if (r < 0.34) {
          const warm = Math.random() < 0.72;
          ctx.fillStyle = warm
            ? `rgba(255,196,138,${0.35 + Math.random() * 0.65})`
            : `rgba(150,190,255,${0.25 + Math.random() * 0.5})`;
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
  const body = mat({ color: "#101116", roughness: 0.9, metalness: 0.1 });
  const glow = new THREE.MeshStandardMaterial({
    color: "#ff5a1f",
    emissive: new THREE.Color("#ff5a1f"),
    emissiveIntensity: 0.7,
  });

  const blocks: Array<[number, number, number, number, number, number]> = [
    [-112, 0, -88, 26, 34, 22],
    [-142, 0, 26, 30, 18, 26],
    [96, 0, -124, 30, 40, 24],
    [124, 0, 24, 26, 22, 26],
    [-74, 0, 118, 30, 12, 22],
    [82, 0, 108, 22, 26, 22],
    [-186, 0, -146, 40, 48, 30],
    [172, 0, -44, 24, 14, 24],
  ];

  blocks.forEach(([x, y, z, w, h, d], i) => {
    const tex = windowTexture();
    tex.repeat.set(Math.max(2, Math.round(w / 6)), Math.max(2, Math.round(h / 4)));
    const facade = new THREE.MeshStandardMaterial({
      color: "#101116",
      roughness: 0.92,
      metalness: 0.1,
      emissive: new THREE.Color("#ffd9b0"),
      emissiveMap: tex,
      emissiveIntensity: 0.9,
    });
    const m = box(w, h, d, facade, x, y + h / 2, z, group);
    m.castShadow = false;
    m.receiveShadow = false;
    if (i % 4 === 0) {
      const strip = box(0.4, h * 0.7, 0.4, glow, x + w / 2 + 0.2, h * 0.45, z, group);
      strip.castShadow = false;
    }
  });

  // road strips
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 9),
    new THREE.MeshStandardMaterial({ color: "#0b0c0f", roughness: 0.35, metalness: 0.4 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.01, 24);
  group.add(road);

  return group;
}

function makeParticles(count: number) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 180;
    positions[i * 3 + 1] = Math.random() * 90;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 180;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: "#cfc7b8",
    size: 0.22,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.45,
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
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.fog = new THREE.FogExp2(0x0a0a0d, 0.0062);

  const sky = makeSky();
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0x2a3550, 0x0a0a0c, 0.32);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffd8b8, 1.45);
  key.position.set(42, 78, 38);
  key.castShadow = !lowPower;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -80;
  key.shadow.camera.right = 80;
  key.shadow.camera.top = 110;
  key.shadow.camera.bottom = -20;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 260;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x6a86ff, 0.28);
  rim.position.set(-60, 40, -50);
  scene.add(rim);

  const ground = makeGround();
  scene.add(ground);

  const building = makeBuilding();
  scene.add(building.group);

  const crane = makeCrane();
  scene.add(crane.root);

  scene.add(makeContext());

  const particles = makeParticles(lowPower ? 320 : 760);
  scene.add(particles);

  const coreGlow = new THREE.PointLight(0xff5a1f, 5, 26, 2);
  coreGlow.position.set(0, 18, 0);
  scene.add(coreGlow);

  const siteLight = new THREE.PointLight(0xffb27a, 16, 46, 2);
  siteLight.position.set(15, 9, 16);
  scene.add(siteLight);

  const update = (p: number, time: number) => {
    const build = buildFromProgress(p);
    building.setBuild(build);
    crane.update(build, time);

    coreGlow.position.y = 8 + build * (FLOORS * FLOOR_H * 0.9);
    coreGlow.intensity = 4.5 + Math.sin(time * 1.4) * 1.2;

    particles.rotation.y = time * 0.006;
    particles.position.y = Math.sin(time * 0.12) * 1.5;

    sky.position.y = 0;
  };

  const dispose = () => {
    envRT.dispose();
    pmrem.dispose();
  };

  return { update, dispose };
}
