// Procedural texture maps. Everything here is drawn in code on a canvas: no
// image files, no downloads. Each generator returns a cached set of maps so
// twenty floors share the same GPU textures.

import * as THREE from "three";

const cache = new Map<string, THREE.Texture>();

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

function tex(c: HTMLCanvasElement, srgb = false): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noise2(x: number, y: number, seed: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = noise2(xi, yi, seed);
  const b = noise2(xi + 1, yi, seed);
  const c = noise2(xi, yi + 1, seed);
  const d = noise2(xi + 1, yi + 1, seed);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(x: number, y: number, seed: number, oct = 4) {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    v += smoothNoise(x * f, y * f, seed + i) * amp;
    f *= 2;
    amp *= 0.5;
  }
  return v;
}

// a normal map from a height field
function normalFromHeight(height: Float32Array, size: number, strength: number) {
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const xl = height[y * size + ((x - 1 + size) % size)];
      const xr = height[y * size + ((x + 1) % size)];
      const yu = height[((y - 1 + size) % size) * size + x];
      const yd = height[((y + 1) % size) * size + x];
      let nx = (xl - xr) * strength;
      let ny = (yu - yd) * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      img.data[i * 4] = (nx * 0.5 + 0.5) * 255;
      img.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i * 4 + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export type Maps = { map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture };

// oak veneer: warm grain running along x, with open pores and a little figure
export function woodMaps(base = "#8a5f37", dark = "#5f3f24", size = 512): Maps {
  const key = `wood:${base}:${dark}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit as unknown as Maps;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const rc = canvas(size);
  const rctx = rc.getContext("2d")!;
  const h = new Float32Array(size * size);
  const b = new THREE.Color(base);
  const d = new THREE.Color(dark);
  const img = ctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const grain = fbm(x * 0.02, y * 0.14, 3, 4);
      const ring = Math.sin((y * 0.08 + grain * 6 + fbm(x * 0.01, y * 0.05, 9, 3) * 3)) * 0.5 + 0.5;
      const pore = smoothNoise(x * 0.9, y * 0.12, 21) > 0.82 ? 0.75 : 1;
      const t = Math.min(1, Math.max(0, ring * 0.55 + grain * 0.45)) * pore;
      img.data[i * 4] = (b.r * (1 - t) + d.r * t) * 255;
      img.data[i * 4 + 1] = (b.g * (1 - t) + d.g * t) * 255;
      img.data[i * 4 + 2] = (b.b * (1 - t) + d.b * t) * 255;
      img.data[i * 4 + 3] = 255;
      const rough = 0.42 + t * 0.3 + (pore < 1 ? 0.12 : 0);
      rimg.data[i * 4] = rough * 255;
      rimg.data[i * 4 + 1] = rough * 255;
      rimg.data[i * 4 + 2] = rough * 255;
      rimg.data[i * 4 + 3] = 255;
      h[i] = ring * 0.6 + grain * 0.4;
    }
  }
  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const maps = { map: tex(c, true), roughnessMap: tex(rc), normalMap: normalFromHeight(h, size, 1.6) };
  cache.set(key, maps as unknown as THREE.Texture);
  return maps;
}

// painted plaster: nearly flat colour with a fine trowel texture
export function plasterMaps(color = "#ddd6cb", size = 512): Maps {
  const key = `plaster:${color}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit as unknown as Maps;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const h = new Float32Array(size * size);
  const base = new THREE.Color(color);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = fbm(x * 0.08, y * 0.08, 5, 4) * 0.6 + fbm(x * 0.4, y * 0.4, 11, 3) * 0.4;
      const shade = 0.94 + n * 0.12;
      img.data[i * 4] = Math.min(255, base.r * shade * 255);
      img.data[i * 4 + 1] = Math.min(255, base.g * shade * 255);
      img.data[i * 4 + 2] = Math.min(255, base.b * shade * 255);
      img.data[i * 4 + 3] = 255;
      h[i] = n;
    }
  }
  ctx.putImageData(img, 0, 0);
  const maps = { map: tex(c, true), normalMap: normalFromHeight(h, size, 0.9) };
  cache.set(key, maps as unknown as THREE.Texture);
  return maps;
}

// upholstery: a woven normal map plus a soft colour variation
export function fabricMaps(color = "#6d6a66", size = 256): Maps {
  const key = `fabric:${color}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit as unknown as Maps;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const h = new Float32Array(size * size);
  const base = new THREE.Color(color);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const weave = (Math.sin(x * 1.9) * 0.5 + 0.5) * 0.5 + (Math.sin(y * 1.9) * 0.5 + 0.5) * 0.5;
      const slub = fbm(x * 0.05, y * 0.05, 7, 3);
      const shade = 0.9 + weave * 0.1 + slub * 0.08;
      img.data[i * 4] = Math.min(255, base.r * shade * 255);
      img.data[i * 4 + 1] = Math.min(255, base.g * shade * 255);
      img.data[i * 4 + 2] = Math.min(255, base.b * shade * 255);
      img.data[i * 4 + 3] = 255;
      h[i] = weave * 0.7 + slub * 0.3;
    }
  }
  ctx.putImageData(img, 0, 0);
  const maps = { map: tex(c, true), normalMap: normalFromHeight(h, size, 2.2) };
  cache.set(key, maps as unknown as THREE.Texture);
  return maps;
}

// a rug: dense pile with a border
export function rugMaps(color = "#b9a184", size = 512): Maps {
  const key = `rug:${color}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit as unknown as Maps;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const h = new Float32Array(size * size);
  const base = new THREE.Color(color);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const pile = fbm(x * 0.5, y * 0.5, 13, 3);
      const soft = fbm(x * 0.02, y * 0.02, 17, 3);
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) < size * 0.06 ? 0.86 : 1;
      const shade = (0.86 + pile * 0.14 + soft * 0.1) * edge;
      img.data[i * 4] = Math.min(255, base.r * shade * 255);
      img.data[i * 4 + 1] = Math.min(255, base.g * shade * 255);
      img.data[i * 4 + 2] = Math.min(255, base.b * shade * 255);
      img.data[i * 4 + 3] = 255;
      h[i] = pile;
    }
  }
  ctx.putImageData(img, 0, 0);
  const maps = { map: tex(c, true), normalMap: normalFromHeight(h, size, 1.4) };
  cache.set(key, maps as unknown as THREE.Texture);
  return maps;
}

// a soft round shadow to sit under furniture: cheap contact darkening
export function blobShadow(): THREE.Texture {
  const key = "blob";
  const hit = cache.get(key);
  if (hit) return hit;
  const size = 128;
  const c = canvas(size);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(0.55, "rgba(0,0,0,0.28)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = tex(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  cache.set(key, t);
  return t;
}

// a leaf with an alpha cutout: a long blade with a midrib and a soft edge, used
// on crossed cards so a plant reads as foliage rather than flat triangles
export function leafTexture(): THREE.Texture {
  const key = "leaf";
  const hit = cache.get(key);
  if (hit) return hit;
  const w = 128;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#4d7d43");
  g.addColorStop(0.5, "#3f6b3a");
  g.addColorStop(1, "#2f5230");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w / 2, 4);
  ctx.bezierCurveTo(w * 0.98, h * 0.3, w * 0.86, h * 0.82, w / 2, h - 4);
  ctx.bezierCurveTo(w * 0.14, h * 0.82, w * 0.02, h * 0.3, w / 2, 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(220,235,210,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, 10);
  ctx.lineTo(w / 2, h - 10);
  ctx.stroke();
  ctx.strokeStyle = "rgba(200,225,190,0.28)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 9; i++) {
    const y = (h / 10) * i;
    ctx.beginPath();
    ctx.moveTo(w / 2, y);
    ctx.lineTo(w * 0.2, y + 18);
    ctx.moveTo(w / 2, y);
    ctx.lineTo(w * 0.8, y + 18);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  cache.set(key, t);
  return t;
}
