"use client";

import { useEffect, useState } from "react";
import {
  FLOORS,
  walkStore,
  subscribeWalk,
  setWalkFloor,
  type WalkPhase,
} from "@/lib/store";

const levels = Array.from({ length: FLOORS }, (_, i) => i + 1);

export default function FloorChooser() {
  const [phase, setPhase] = useState<WalkPhase>(walkStore.phase);
  const [floor, setFloor] = useState(walkStore.floor);

  useEffect(() => {
    const sync = () => {
      setPhase(walkStore.phase);
      setFloor(walkStore.floor);
    };
    sync();
    return subscribeWalk(sync);
  }, []);

  const open = phase === "choose";
  const inside = phase === "inside";
  const label = String(floor + 1).padStart(2, "0");

  return (
    <>
      {/* desktop: a panel that comes back every time the visitor descends */}
      <aside
        aria-hidden={!open}
        className={`fixed right-6 top-1/2 z-30 hidden w-[286px] -translate-y-1/2 border border-bone/12 bg-ink/85 p-5 backdrop-blur-md transition-all duration-500 md:block ${
          open ? "pointer-events-auto translate-x-0 opacity-100" : "pointer-events-none translate-x-6 opacity-0"
        }`}
      >
        <div className="flex items-baseline justify-between">
          <span className="mono text-ember">Walk a level</span>
          <span className="mono text-bone/35">01 / 20</span>
        </div>
        <div className="rule my-3" />
        <div className="grid grid-cols-4 gap-1.5">
          {levels.map((n) => {
            const active = n - 1 === floor;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setWalkFloor(n - 1)}
                aria-pressed={active}
                aria-label={`Walk level ${n}`}
                className={`mono tabular-nums border py-2 transition-colors ${
                  active
                    ? "border-ember bg-ember text-ink"
                    : "border-bone/15 text-bone/65 hover:border-ember/70 hover:text-ember"
                }`}
              >
                {String(n).padStart(2, "0")}
              </button>
            );
          })}
        </div>
        <div className="rule my-3" />
        <div className="flex items-end justify-between">
          <div>
            <div className="mono text-bone/35">Selected</div>
            <div className="display text-3xl leading-none text-bone">Level {label}</div>
          </div>
          <div className="mono text-right leading-relaxed text-bone/40">
            Scroll to
            <br />
            walk it
          </div>
        </div>
      </aside>

      {/* mobile: the same choice as a sheet along the bottom */}
      <div
        aria-hidden={!open}
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-bone/12 bg-ink/92 px-4 pb-5 pt-4 backdrop-blur-md transition-all duration-500 md:hidden ${
          open ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
        }`}
      >
        <div className="flex items-baseline justify-between">
          <span className="mono text-ember">Walk a level</span>
          <span className="mono text-bone/35">Level {label}</span>
        </div>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {levels.map((n) => {
            const active = n - 1 === floor;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setWalkFloor(n - 1)}
                aria-pressed={active}
                aria-label={`Walk level ${n}`}
                className={`mono tabular-nums border py-2 ${
                  active
                    ? "border-ember bg-ember text-ink"
                    : "border-bone/15 text-bone/65"
                }`}
              >
                {String(n).padStart(2, "0")}
              </button>
            );
          })}
        </div>
      </div>

      {/* while walking: which level you are in */}
      <div
        aria-hidden={!inside}
        className={`pointer-events-none fixed right-6 top-24 z-30 border border-bone/12 bg-ink/70 px-4 py-2 backdrop-blur-md transition-opacity duration-500 ${
          inside ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="mono text-bone/40">Inside</div>
        <div className="display text-2xl leading-none text-bone">
          Level {label} <span className="text-ember">/</span>
        </div>
      </div>
    </>
  );
}
