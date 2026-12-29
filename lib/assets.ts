// Loaded texture sets and the environment. Sources are Poly Haven (CC0, no
// attribution required, commercial use allowed):
//   plank_flooring_04, white_plaster_02, rough_linen, cotton_jersey,
//   oak_veneer_02, venice_sunset (HDRI)
// Each map is downscaled to 1024 and recompressed to keep the payload small.

import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";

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
  env: THREE.Texture;
};

let ready: Assets | null = null;
export const assets = () => ready;

export async function loadAssets(): Promise<Assets> {
  if (ready) return ready;
  const tl = new THREE.TextureLoader();
  const one = (url: string, srgb = false) =>
    new Promise<THREE.Texture>((res, rej) =>
      tl.load(
        url,
        (t) => {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = 4;
          if (srgb) t.colorSpace = THREE.SRGBColorSpace;
          res(t);
        },
        undefined,
        rej
      )
    );
  const set = async (base: string, hasRough = true): Promise<TexSet> => {
    const [map, normalMap, roughnessMap] = await Promise.all([
      one(`/tex/${base}_Diffuse.jpg`, true),
      one(`/tex/${base}_nor_gl.jpg`),
      hasRough ? one(`/tex/${base}_Rough.jpg`) : Promise.resolve(undefined as unknown as THREE.Texture),
    ]);
    return { map, normalMap, roughnessMap: roughnessMap || undefined };
  };

  const [floor, wall, linen, jersey, oak, wool, env] = await Promise.all([
    set("plank_flooring_04"),
    set("white_plaster_02"),
    set("rough_linen", false),
    set("cotton_jersey", false),
    set("oak_veneer_02"),
    set("wool"),
    new Promise<THREE.Texture>((res, rej) =>
      new RGBELoader().load(
        "/tex/venice_sunset.hdr",
        (t) => {
          t.mapping = THREE.EquirectangularReflectionMapping;
          res(t);
        },
        undefined,
        rej
      )
    ),
  ]);

  ready = { floor, wall, linen, jersey, oak, wool, env };
  return ready;
}
