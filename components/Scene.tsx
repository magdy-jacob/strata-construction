"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createWorld } from "@/lib/world";
import { loadAssets } from "@/lib/assets";
import { planFor } from "@/lib/plans";
import { premiumCamera } from "@/lib/premium";
import { scrollStore, walkStore, updateWalk } from "@/lib/store";

export default function Scene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isMobile = window.matchMedia("(max-width: 820px)").matches;
    const params = new URLSearchParams(location.search);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("static");

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobile,
      powerPreference: "high-performance",
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.6 : 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.68;
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    // ?info=1 exposes the draw-call and triangle counts so the cost of the
    // twenty floors can be measured instead of guessed at
    if (params.has("info")) (window as unknown as { __info: THREE.WebGLInfo }).__info = renderer.info;
    if (params.has("dbg")) {
      const w = window as unknown as { __path: (floor: number) => unknown };
      (window as unknown as { __ray: () => unknown }).__ray = () => {
        const rc = new THREE.Raycaster();
        rc.set(camera.position, camera.getWorldDirection(new THREE.Vector3()));
        const hits = rc.intersectObjects(scene.children, true);
        return hits.slice(0, 3).map((h) => ({
          d: +h.distance.toFixed(2),
          type: h.object.type,
          geo: (h.object as THREE.Mesh).geometry?.type,
          col: (h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial).color
            ? (h.object as THREE.Mesh).material && ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()
            : null,
          pos: h.point.toArray().map((v) => +v.toFixed(2)),
        }));
      };
      (window as unknown as { __cam: () => unknown }).__cam = () => ({
        p: scrollStore.value,
        target: scrollStore.target,
        floor: walkStore.floor,
        pos: camera.position.toArray(),
        look: [camLook.x, camLook.y, camLook.z],
        fov: camera.fov,
      });
      w.__path = (floor: number) => {
        const plan = planFor(floor);
        return {
          keys: world.debugKeys(floor),
          rooms: plan.rooms.map((r) => ({ ...r.rect, door: r.door, kind: r.kind })),
          hall: plan.hall,
        };
      };
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#08080a");

    const camera = new THREE.PerspectiveCamera(
      isMobile ? 58 : 42,
      host.clientWidth / host.clientHeight,
      0.1,
      900
    );
    camera.position.set(34, 18, 46);

    // texture sets and the HDRI: build the world after they land so the first
    // frame is already the finished look
    const assetsReady = loadAssets()
      .then((a) => {
        scene.environment = a.env;
        scene.environmentIntensity = 0.65;
      })
      .catch(() => undefined);

    const world = createWorld(scene, renderer, isMobile);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.4 : 1.8));
    composer.setSize(host.clientWidth, host.clientHeight);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(host.clientWidth, host.clientHeight),
      isMobile ? 0.28 : 0.34,
      0.55,
      0.85
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3();
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const onPointer = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const onResize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloom.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // a fixed hero camera for the side-by-side proof: stands in the premium
    // living room's doorway, a little to one side, and looks across the room at
    // the media wall, the way the reference is framed
    let hero: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
    if (params.has("hero")) {
      const room = planFor(0).rooms.find((r) => r.kind === "living");
      if (room) {
        camera.fov = 56;
        camera.updateProjectionMatrix();
        const c = premiumCamera(room);
        hero = { pos: new THREE.Vector3(...c.pos), look: new THREE.Vector3(...c.look) };
      }
    }

    // a fixed exterior camera for the dusk tower shot
    if (params.has("cam")) {
      camera.fov = 44;
      camera.updateProjectionMatrix();
      hero = { pos: new THREE.Vector3(70, 50, 102), look: new THREE.Vector3(0, 33, 0) };
    }

    const clock = new THREE.Clock();
    let first = true;

    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      const damp = reduce ? 1 : 0.085;
      scrollStore.value += (scrollStore.target - scrollStore.value) * damp;
      const p = scrollStore.value;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      updateWalk(p);
      const floor = walkStore.floor;
      world.setWalkFloor(floor);
      if (hero) {
        camera.position.copy(hero.pos);
        camera.lookAt(hero.look);
      } else {
        world.cameraAt(p, camPos, camLook);
        camera.position.set(camPos.x + pointer.x * 1.4, camPos.y - pointer.y * 0.9, camPos.z);
        camera.lookAt(camLook);
      }

      // indoors the lens opens up: 42 degrees is the exterior's framing and it
      // makes a room read as a corridor, so ease to 62 while the walk is inside
      if (!hero) {
        const wantFov = walkStore.phase === "inside" ? 62 : isMobile ? 58 : 42;
        if (Math.abs(camera.fov - wantFov) > 0.02) {
          camera.fov += (wantFov - camera.fov) * (reduce ? 1 : 0.18);
          camera.updateProjectionMatrix();
        }
      }

      world.update(p, t);
      composer.render();

      if (first) {
        first = false;
        setReady(true);
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      world.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 h-[100svh] w-full"
      style={{ opacity: ready ? 1 : 0, transition: "opacity 900ms ease" }}
    />
  );
}
