"use client";

import { useEffect, useRef } from "react";
import { scrollStore, buildFromProgress } from "@/lib/store";

const FLOORS = 20;
const FLOOR_H = 3.2;

export default function Hud() {
  const levelRef = useRef<HTMLSpanElement>(null);
  const heightRef = useRef<HTMLSpanElement>(null);
  const cycleRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const p = scrollStore.value;
      const build = buildFromProgress(p);
      const levels = Math.min(FLOORS, Math.floor(build * FLOORS + 0.001));
      if (levelRef.current) levelRef.current.textContent = String(levels).padStart(2, "0");
      if (heightRef.current) heightRef.current.textContent = (levels * FLOOR_H).toFixed(1);
      if (cycleRef.current) cycleRef.current.textContent = String(Math.max(1, levels)).padStart(2, "0");
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.max(0.02, build)})`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div data-hud className="pointer-events-none fixed inset-x-0 bottom-0 z-30 hidden md:block">
      <div className="mx-auto flex max-w-[1500px] items-end justify-between px-8 pb-6">
        <div className="flex items-end gap-8">
          <div>
            <div className="mono text-bone/40">Level</div>
            <div className="flex items-baseline gap-1">
              <span ref={levelRef} className="display text-5xl tabular-nums text-bone">
                00
              </span>
              <span className="mono text-bone/40">/ 20</span>
            </div>
          </div>
          <div>
            <div className="mono text-bone/40">Height</div>
            <div className="flex items-baseline gap-1">
              <span ref={heightRef} className="display text-3xl tabular-nums text-ember">
                0.0
              </span>
              <span className="mono text-bone/40">m</span>
            </div>
          </div>
          <div>
            <div className="mono text-bone/40">Crane cycle</div>
            <div className="flex items-baseline gap-1">
              <span ref={cycleRef} className="display text-3xl tabular-nums text-bone/70">
                01
              </span>
              <span className="mono text-bone/40">/ 20</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="mono text-bone/40">Cast progress</div>
          <div className="h-[2px] w-40 bg-bone/15">
            <div ref={barRef} className="h-full origin-left bg-ember" style={{ transform: "scaleX(0.02)" }} />
          </div>
        </div>
      </div>
    </div>
  );
}
