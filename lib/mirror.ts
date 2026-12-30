import * as THREE from "three";

// The bathroom mirror. It is a real reflection: a cube map captured at the
// mirror's own position inside the room it hangs in, taken when the walk
// arrives on that level. One capture per level and nothing per frame - a
// planar reflector would render the whole scene a second time every frame,
// which is exactly the cost this site cannot pay.

let material: THREE.MeshPhysicalMaterial | null = null;
let target: THREE.WebGLCubeRenderTarget | null = null;
let camera: THREE.CubeCamera | null = null;

export function mirrorMaterial() {
  if (!material) {
    // 128 is enough: a bathroom mirror is 0.7 m wide and the frame it sits in
    // is darker than the reflection, so the edges of the cube map never show
    target = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: false,
      type: THREE.HalfFloatType,
    });
    material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#dfe8ec"),
      // not quite a perfect metal: a mirror that reflects a dark corner at
      // metalness 1 goes black, and a black half is worse than a flat panel.
      // A little diffuse keeps the surface reading as glass with silver behind
      // it, and the reflection sits on top.
      metalness: 0.82,
      roughness: 0.075,
      envMap: target.texture,
      envMapIntensity: 1.5,
    });
  }
  return material;
}

export function bakeMirror(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  pos: THREE.Vector3,
  hide: THREE.Object3D[]
) {
  mirrorMaterial();
  if (!camera || !target) camera = new THREE.CubeCamera(0.05, 13, target as THREE.WebGLCubeRenderTarget);

  // the mirror must not appear in its own reflection, and the shadow maps are
  // already correct for this frame: re-rendering them six times would cost
  // more than the capture itself
  const wasVisible = hide.map((o) => o.visible);
  hide.forEach((o) => {
    o.visible = false;
  });
  const auto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;

  // A room lit for a camera at eye height goes very dark in the lower half of
  // a mirror, which reflects the floor from a metre and a half up. The capture
  // is taken with the ambient lifted so the mirror carries the room instead of
  // going black under the horizon; the room itself is untouched.
  const ambient = scene.environmentIntensity;
  scene.environmentIntensity = (ambient ?? 1) * 2.6;

  camera.position.copy(pos);
  camera.update(renderer, scene);

  scene.environmentIntensity = ambient;
  renderer.shadowMap.autoUpdate = auto;
  hide.forEach((o, i) => {
    o.visible = wasVisible[i];
  });
}

export const mirrorReady = () => !!material;
