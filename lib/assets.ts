// Loaded texture sets and the environment. Sources are Poly Haven (CC0, no
// attribution required, commercial use allowed):
//   plank_flooring_04, white_plaster_02, rough_linen, cotton_jersey,
//   oak_veneer_02, venice_sunset (HDRI)
// Each map is downscaled to 1024 and recompressed to keep the payload small.
//
// The files are fetched by hand rather than handed to THREE.TextureLoader so
// the preloader can count the bytes as they land. A texture that fails is
// skipped: the site falls back to its procedural maps instead of holding the
// visitor on the loading screen for a file that is never coming.

import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { assetBytes, assetFileDone, assetFileStart, assetTotal } from "./loadstore";

export type TexSet = {
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
};

export type Assets = {
  wool: TexSet;
  floor: TexSet;
  wall: TexSet;
  linen: TexSet;
  jersey: TexSet;
  oak: TexSet;
  env?: THREE.Texture;
};

let ready: Assets | null = null;
export const assets = () => ready;

const FILES = 17;

async function grab(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > 0) assetTotal(len);
  if (!res.body) {
    const buf = await res.arrayBuffer();
    assetBytes(buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      got += value.byteLength;
      assetBytes(value.byteLength);
    }
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}

const decode = (buf: ArrayBuffer, url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const blob = new Blob([buf], { type: "image/jpeg" });
    const href = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      URL.revokeObjectURL(href);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(href);
      reject(new Error(`decode ${url}`));
    };
    img.src = href;
  });

export async function loadAssets(): Promise<Assets> {
  if (ready) return ready;
  assetFileStart(FILES);

  // one file, counted either way: a miss is a file that finished badly, not a
  // step that never ends
  const file = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      const v = await fn();
      assetFileDone();
      return v;
    } catch {
      assetFileDone(true);
      return fallback;
    }
  };

  const one = (url: string, srgb = false) =>
    file(async () => {
      const buf = await grab(url);
      const img = await decode(buf, url);
      const t = new THREE.Texture(img);
      t.needsUpdate = true;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }, undefined as THREE.Texture | undefined);

  const set = async (base: string, hasRough = true): Promise<TexSet> => {
    const [map, normalMap, roughnessMap] = await Promise.all([
      one(`/tex/${base}_Diffuse.jpg`, true),
      one(`/tex/${base}_nor_gl.jpg`),
      hasRough ? one(`/tex/${base}_Rough.jpg`) : Promise.resolve(undefined),
    ]);
    return { map, normalMap, roughnessMap };
  };

  const env = file(async () => {
    const buf = await grab("/tex/venice_sunset.hdr");
    // RGBELoader hands back a DataTexture; three's typings name it RGBE
    const t = new RGBELoader().parse(buf) as unknown as THREE.Texture;
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.needsUpdate = true;
    return t;
  }, undefined as THREE.Texture | undefined);

  const [floor, wall, linen, jersey, oak, wool, hdr] = await Promise.all([
    set("plank_flooring_04"),
    set("white_plaster_02"),
    set("rough_linen", false),
    set("cotton_jersey", false),
    set("oak_veneer_02"),
    set("wool"),
    env,
  ]);

  const out: Assets = { floor, wall, linen, jersey, oak, wool, env: hdr };
  ready = out;
  return out;
}
