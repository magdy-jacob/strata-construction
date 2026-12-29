"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createWorld } from "@/lib/world";
import { loadAssets } from "@/lib/assets";
import { doorPoint, faceSide, planFor } from "@/lib/plans";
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
    renderer.toneMappingExposure = 0.82;
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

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
        scene.environmentIntensity = 0.7;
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
        const along = room.door === "front" || room.door === "back" ? "x" : "z";
        const p0 = doorPoint(room, 1.0);
        const f0 = doorPoint({ ...room, door: faceSide(room) }, 0.7);
        const shift = 1.45;
        hero = {
          pos: new THREE.Vector3(
            along === "x" ? p0[0] + shift : p0[0],
            1.58,
            along === "x" ? p0[1] : p0[1] + shift
          ),
          look: new THREE.Vector3(
            along === "x" ? f0[0] - shift * 0.55 : f0[0],
            1.12,
            along === "x" ? f0[1] : f0[1] - shift * 0.55
          ),
        };
      }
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
