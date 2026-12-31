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
import { CAM_EXTERIOR, scrollStore, trackStore, walkStore, updateWalk } from "@/lib/store";
import { markFonts, markFrame, markWorld } from "@/lib/loadstore";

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
    // 2x on a retina laptop is four times the pixels of 1x for a difference
    // you have to hold the screen against your face to see; 1.5 keeps the
    // picture crisp and gives the frame a third of its pixels back
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.68;
    renderer.shadowMap.enabled = !isMobile;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    // ?info=1 exposes per-frame draw calls, triangles and frame time so the
    // cost of the twenty floors can be measured instead of guessed at. The
    // composer draws several passes a frame, so the counter is reset once per
    // frame and read after the last pass: the number is the whole frame, not
    // the last pass of it.
    const probe = params.has("info")
      ? { frames: [] as number[], cpu: [] as number[], last: 0, scene: null as THREE.Scene | null }
      : null;
    if (probe) {
      renderer.info.autoReset = false;
      const median = (a: number[]) => {
        if (!a.length) return 0;
        const s = [...a].sort((x, y) => x - y);
        return +s[Math.floor(s.length / 2)].toFixed(2);
      };
      (window as unknown as { __stats: () => unknown }).__stats = () => {
        let meshes = 0;
        probe.scene?.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes++;
        });
        const frames = probe.frames;
        const over = frames.filter((f) => f > 20).length;
        return {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          programs: renderer.info.programs?.length ?? 0,
          meshes,
          frames: frames.length,
          frameMs: median(frames),
          frameP90: frames.length ? +[...frames].sort((x, y) => x - y)[Math.floor(frames.length * 0.9)].toFixed(2) : 0,
          cpuMs: median(probe.cpu),
          over20ms: over,
        };
      };
      (window as unknown as { __reset: () => void }).__reset = () => {
        probe.frames.length = 0;
        probe.cpu.length = 0;
      };
    }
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
        camP: trackStore.live ? CAM_EXTERIOR + (1 - CAM_EXTERIOR) * trackStore.value : CAM_EXTERIOR * scrollStore.value,
        track: trackStore.value,
        live: trackStore.live,
        floor: walkStore.floor,
        phase: walkStore.phase,
        pos: camera.position.toArray(),
        look: [camLook.x, camLook.y, camLook.z],
        fov: camera.fov,
      });
      w.__path = (floor: number) => {
        const plan = planFor(floor);
        return {
          keys: world ? world.debugKeys(floor) : [],
          // the stops themselves, not just the interpolated camera keys: with
          // only the keys it was impossible to tell which stop a frame came
          // from, or why a stop aimed where it did
          stops: plan.stops.map((s) => ({ of: s.of, pos: s.pos, look: s.look, aim: s.aim ?? null })),
          rooms: plan.rooms.map((r) => ({ ...r.rect, door: r.door, kind: r.kind, face: r.face })),
          hall: plan.hall,
        };
      };
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#08080a");
    if (probe) probe.scene = scene;

    const camera = new THREE.PerspectiveCamera(
      isMobile ? 58 : 42,
      host.clientWidth / host.clientHeight,
      0.1,
      900
    );
    camera.position.set(34, 18, 46);

    // texture sets and the HDRI. A map that never arrives leaves the world on
    // its procedural stand-in rather than failing the load.
    const assetsReady = loadAssets()
      .then((a) => {
        if (a.env) {
          scene.environment = a.env;
          scene.environmentIntensity = 0.65;
        }
      })
      .catch(() => undefined);

    // the type is part of the picture: a font that swaps in after the reveal
    // moves every heading on the page, so the display and mono faces count as
    // part of what has to be ready
    const fontsReady = Promise.race([
      (document.fonts && document.fonts.ready) || Promise.resolve(),
      new Promise((r) => setTimeout(r, 3000)),
    ]).then(() => markFonts());

    // The twenty floors are assembled on the frame after this one, not inside
    // it: the loading screen gets to paint its first real number before the
    // build takes the main thread.
    let world: ReturnType<typeof createWorld> | null = null;
    // build every program the finished material set needs before the screen
    // comes down, so the first revealed frames do not stutter while the driver
    // compiles shaders
    const compile = () => {
      if (world) renderer.compile(scene, camera);
    };
    requestAnimationFrame(() => {
      window.setTimeout(() => {
        if (world) return;
        world = createWorld(scene, renderer, isMobile);
        markWorld();
        compile();
      }, 16);
    });
    Promise.all([assetsReady, fontsReady]).then(compile);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.4 : 1.8));
    composer.setSize(host.clientWidth, host.clientHeight);
    composer.addPass(new RenderPass(scene, camera));
    // the bloom was lifting every lit surface in a small room: at 0.34 with a
    // 0.85 threshold the ceiling panels and the glazing bled over the walls and
    // the joinery lost its tone. Lower strength, higher threshold: the windows
    // still glow, the room keeps its contrast.
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(host.clientWidth, host.clientHeight),
      isMobile ? 0.16 : 0.2,
      0.5,
      0.95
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
        camera.fov = 46;
        camera.updateProjectionMatrix();
        const c = premiumCamera(room);
        hero = { pos: new THREE.Vector3(...c.pos), look: new THREE.Vector3(...c.look) };
      }
    }

    // ?eye=x,y,z&at=x,y,z pins the camera anywhere in the world, so a framing
    // can be tried without rebuilding the walk. Debug only, and gated behind
    // ?dbg so nothing in a normal visit can move the camera off the walk.
    if (params.has("dbg") && params.has("eye") && params.has("at")) {
      const e = (params.get("eye") || "").split(",").map(Number);
      const a = (params.get("at") || "").split(",").map(Number);
      if (e.length === 3 && a.length === 3 && e.every((n) => !Number.isNaN(n))) {
        camera.fov = Number(params.get("fov") || 50);
        camera.updateProjectionMatrix();
        hero = { pos: new THREE.Vector3(e[0], e[1], e[2]), look: new THREE.Vector3(a[0], a[1], a[2]) };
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
    let elapsed = 0;

    renderer.setAnimationLoop(() => {
      const t0 = probe ? performance.now() : 0;
      if (probe) renderer.info.reset();
      // time-based smoothing, so the glide is the same on a 30 Hz screen as on
      // a 120 Hz one, and a frame that took half a second does not fling the
      // camera across the room
      const dt = Math.min(0.1, clock.getDelta());
      elapsed += dt;
      const t = elapsed;
      const damp = reduce ? 1 : 1 - Math.exp(-dt * 5.3);
      scrollStore.value += (scrollStore.target - scrollStore.value) * damp;
      trackStore.value += (trackStore.target - trackStore.value) * damp;
      const p = scrollStore.value;
      // the camera's own progress: the tower from outside up to the walk track,
      // then the whole track is the walk
      const camP = trackStore.live
        ? CAM_EXTERIOR + (1 - CAM_EXTERIOR) * trackStore.value
        : CAM_EXTERIOR * p;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      updateWalk(camP, trackStore.live);
      if (world) world.setWalkFloor(walkStore.floor);
      if (hero) {
        camera.position.copy(hero.pos);
        camera.lookAt(hero.look);
      } else if (world) {
        world.cameraAt(camP, camPos, camLook);
        camera.position.set(camPos.x + pointer.x * 1.4, camPos.y - pointer.y * 0.9, camPos.z);
        camera.lookAt(camLook);
      }

      // indoors the lens opens up: 42 degrees is the exterior's framing and it
      // makes a room read as a corridor, so ease to 62 while the walk is inside
      if (!hero) {
        // 62 degrees indoors was wide enough that the floor under the lens took
        // the bottom half of every room frame. 50 still holds a room from its
        // doorway and gives the frame back to the furniture and the far wall.
        const wantFov = walkStore.phase === "inside" ? (isMobile ? 56 : 50) : isMobile ? 58 : 42;
        if (Math.abs(camera.fov - wantFov) > 0.02) {
          camera.fov += (wantFov - camera.fov) * (reduce ? 1 : 0.18);
          camera.updateProjectionMatrix();
        }
      }

      if (world) world.update(p, t);
      composer.render();

      if (probe) {
        const now = performance.now();
        if (probe.last) {
          const dt = now - probe.last;
          // the first frames after a load carry the shader compile, so they are
          // dropped rather than averaged in
          if (probe.frames.length < 400 && dt < 5000) probe.frames.push(dt);
        }
        probe.last = now;
        probe.cpu.push(now - t0);
        if (probe.cpu.length > 400) probe.cpu.shift();
      }

      if (first) {
        first = false;
        setReady(true);
        markFrame();
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      world?.dispose();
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
