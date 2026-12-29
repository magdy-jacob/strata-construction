"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createWorld, cameraAt } from "@/lib/world";
import { scrollStore } from "@/lib/store";

export default function Scene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isMobile = window.matchMedia("(max-width: 820px)").matches;
    const params = new URLSearchParams(location.search);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("static");
    const camParam = params.get("cam");
    const tParam = params.has("t") ? Number(params.get("t")) : null;
    let pOverride = params.has("p") ? Number(params.get("p")) : NaN;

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

    const clock = new THREE.Clock();
    let first = true;

    renderer.setAnimationLoop(() => {
      const t = tParam ?? clock.getElapsedTime();
      const damp = reduce ? 1 : 0.085;
      scrollStore.value += (scrollStore.target - scrollStore.value) * damp;
      const p = Number.isFinite(pOverride) ? pOverride : scrollStore.value;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      cameraAt(p, camPos, camLook);
      camera.position.set(camPos.x + pointer.x * 1.4, camPos.y - pointer.y * 0.9, camPos.z);
      camera.lookAt(camLook);
      if (camParam) { const v = camParam.split(',').map(Number); camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); }

      world.update(p, t);
      composer.render();
      (window as unknown as { __progress?: number }).__progress = p;
      (window as unknown as { __setP?: (v: number) => void }).__setP = (v: number) => { pOverride = v; };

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
