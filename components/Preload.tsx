"use client";

import { useEffect, useState } from "react";
import { forceReveal, loadNote, loadStore, skipLoad, subscribeLoad } from "@/lib/loadstore";

type Snapshot = {
  percent: number;
  note: string;
  detail: string;
  revealed: boolean;
  failed: number;
};

const read = (): Snapshot => {
  const s = loadStore;
  const mb = (n: number) => (n / 1048576).toFixed(1);
  const detail =
    s.stage === "assets"
      ? s.bytesTotal
        ? `${mb(s.bytes)} / ${mb(s.bytesTotal)} MB`
        : `${s.filesDone} / ${s.filesTotal} files`
      : s.stage === "ready"
      ? "Level 08 standing by"
      : `${s.filesDone} / ${s.filesTotal} files`;
  return { percent: s.percent, note: loadNote(), detail, revealed: s.revealed, failed: s.failed };
};

// The first thing on the page: what is still arriving, in the site's own type.
// It comes down when the walk is actually ready - every texture decoded, the
// level built, the first frame drawn - so the site never assembles itself in
// front of the visitor while they scroll.
export default function Preload() {
  const [s, setS] = useState<Snapshot>(read);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(location.search).has("noload")) {
      skipLoad();
      setS(read());
      return;
    }
    document.documentElement.classList.add("is-loading");
    const sync = () => setS(read());
    sync();
    if (new URLSearchParams(location.search).has("dbg")) {
      (window as unknown as { __load: typeof loadStore }).__load = loadStore;
    }
    const off = subscribeLoad(sync);
    // a file that never arrives must not trap anyone here: the page comes up
    // with what did load, and the missing map falls back to its procedural
    // stand-in
    const guard = window.setTimeout(() => forceReveal("slow"), 15000);
    if (loadStore.revealed) window.clearTimeout(guard);
    return () => {
      off();
      window.clearTimeout(guard);
    };
  }, []);

  useEffect(() => {
    if (!s.revealed) return;
    document.documentElement.classList.remove("is-loading");
    const t = window.setTimeout(() => setGone(true), 900);
    return () => window.clearTimeout(t);
  }, [s.revealed]);

  if (gone) return null;

  return (
    <div
      aria-hidden={s.revealed}
      className={`fixed inset-0 z-[100] bg-ink transition-opacity duration-700 ${
        s.revealed ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* the tower's own grid, very faint, so the screen belongs to the site */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(237,234,227,0.05) 1px, transparent 1px)",
          backgroundSize: "12.5% 100%",
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-[radial-gradient(ellipse_60%_100%_at_20%_100%,rgba(255,90,31,0.14),transparent_70%)]" />

      <div className="relative flex h-full flex-col justify-between px-6 py-6 md:px-10 md:py-8">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <span className="display text-2xl text-bone">STRATA</span>
            <span className="mb-2 block h-1.5 w-1.5 bg-ember" />
          </div>
          <p className="mono text-bone/35">31.20° N / 29.92° E</p>
        </div>

        <div
          className={`transition-transform duration-700 ${s.revealed ? "translate-y-4" : "translate-y-0"}`}
        >
          <div className="flex items-end justify-between">
            <p className="mono text-ember">{s.note}</p>
            <p className="mono text-bone/30">{s.detail}</p>
          </div>
          <div className="mt-3 flex items-end gap-3 md:gap-5">
            <span
              role="progressbar"
              aria-valuenow={s.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Loading the walk"
              className="display block text-[30vw] leading-[0.78] tabular-nums text-bone md:text-[13vw]"
            >
              {String(s.percent).padStart(2, "0")}
            </span>
            <span className="display mb-2 text-2xl text-bone/35 md:mb-4 md:text-3xl">%</span>
          </div>
          <div className="mt-6 h-[2px] w-full bg-bone/12 md:mt-8">
            <div
              className="h-full origin-left bg-ember transition-transform duration-300 ease-out"
              style={{ transform: `scaleX(${Math.max(0.008, s.percent / 100)})` }}
            />
          </div>
        </div>

        <div className="flex items-end justify-between">
          <p className="mono text-bone/30">
            {s.failed > 0 && !s.revealed
              ? `${s.failed} file${s.failed > 1 ? "s" : ""} skipped`
              : "Building the walk"}
          </p>
          <p className="mono text-bone/30">20 levels · 64 m</p>
        </div>
      </div>
    </div>
  );
}
