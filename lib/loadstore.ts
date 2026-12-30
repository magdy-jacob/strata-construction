// Everything the site has to have in hand before the walk is worth showing,
// and how far along it is. Every number here moves because a step actually
// finished: bytes that arrived, fonts that resolved, a world that was built, a
// frame that was drawn. Nothing is on a timer, so a fast connection finishes
// fast and a slow one shows the truth.

export type LoadStage = "assets" | "world" | "fonts" | "frame" | "ready";

type Listener = () => void;

export const loadStore = {
  stage: "assets" as LoadStage,
  // whole percent, monotonic: it only ever climbs, so a late file that arrives
  // after the rest cannot make the bar jump backwards
  percent: 0,
  bytes: 0,
  bytesTotal: 0,
  filesDone: 0,
  filesTotal: 17,
  failed: 0,
  revealed: false,
  // why the screen came down early, when it did
  forced: "" as "" | "slow" | "error",
};

const listeners = new Set<Listener>();
export const subscribeLoad = (fn: Listener) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const emit = () => listeners.forEach((fn) => fn());

// the four things that have to happen, weighted by how long each one takes on
// a normal connection. Bytes carry most of the wait, so they carry most of the
// number; the world build and the first frame are the tail.
const WEIGHT = { assets: 0.78, fonts: 0.06, world: 0.08, frame: 0.08 };
const done = { assets: 0, fonts: 0, world: 0, frame: 0 };

const recompute = () => {
  const sum =
    WEIGHT.assets * done.assets +
    WEIGHT.fonts * done.fonts +
    WEIGHT.world * done.world +
    WEIGHT.frame * done.frame;
  const pct = Math.min(100, Math.floor(sum * 100));
  if (pct > loadStore.percent) loadStore.percent = pct;

  if (loadStore.revealed) return;
  if (
    done.assets >= 1 &&
    loadStore.filesDone >= loadStore.filesTotal &&
    done.world >= 1 &&
    done.fonts >= 1 &&
    done.frame >= 1
  ) {
    loadStore.stage = "ready";
    loadStore.percent = 100;
    reveal();
    return;
  }
  // the stage names the thing still outstanding, in the order it usually lands
  if (done.assets < 1) loadStore.stage = "assets";
  else if (done.world < 1) loadStore.stage = "world";
  else if (done.fonts < 1) loadStore.stage = "fonts";
  else loadStore.stage = "frame";
  emit();
};

const reveal = () => {
  if (loadStore.revealed) return;
  loadStore.revealed = true;
  emit();
};

// ?noload=1: the scripts that photograph the site do not need the screen
export const skipLoad = () => {
  loadStore.percent = 100;
  reveal();
};

export const forceReveal = (why: "slow" | "error") => {
  loadStore.forced = why;
  loadStore.percent = Math.max(loadStore.percent, 100);
  reveal();
};

/* --------------------------------- assets -------------------------------- */

export const assetFileStart = (total: number) => {
  loadStore.filesTotal = total;
  emit();
};

export const assetTotal = (bytes: number) => {
  loadStore.bytesTotal += bytes;
  emit();
};

export const assetBytes = (n: number) => {
  loadStore.bytes += n;
  const byBytes = loadStore.bytesTotal > 0 ? loadStore.bytes / loadStore.bytesTotal : 0;
  // The total only knows the files whose headers have arrived, so bytes alone
  // read 100% while a dozen files have not even started. The file count caps
  // it, and stops one byte short of 1 until the last file has landed.
  const byFiles = (loadStore.filesDone + 0.95) / Math.max(1, loadStore.filesTotal);
  done.assets = Math.min(1, Math.min(byBytes, byFiles));
  recompute();
};

export const assetFileDone = (failed = false) => {
  loadStore.filesDone += 1;
  if (failed) loadStore.failed += 1;
  // a file with no length header still counts as progress, so a server that
  // hides sizes cannot freeze the number at zero
  done.assets = Math.max(done.assets, loadStore.filesDone / Math.max(1, loadStore.filesTotal));
  recompute();
};

/* ------------------------------- the rest -------------------------------- */

export const markWorld = () => {
  done.world = 1;
  recompute();
};

export const markFonts = () => {
  done.fonts = 1;
  recompute();
};

export const markFrame = () => {
  done.frame = 1;
  recompute();
};

export const loadNote = () => {
  const { stage, filesDone, filesTotal, bytes, bytesTotal } = loadStore;
  if (stage === "assets") return `Materials ${filesDone} / ${filesTotal}`;
  if (stage === "fonts") return "Setting the type";
  if (stage === "world") return "Assembling the level";
  if (stage === "frame") return "Drawing the first frame";
  return bytesTotal ? "Ready" : "Ready";
};
