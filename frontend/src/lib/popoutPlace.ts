// Where each pop-out window last stood (plans/MULTI_WINDOW_PLAN.md step 7). Lazy: the pop-out host and its
// Preferences row are the only readers.
//
// Only the desktop shell knows a window's place: it writes `__qzFrame` into the pop-out's own page
// (src-tauri/src/popout_place.rs), x and y in PHYSICAL pixels, w and h in logical ones. A plain browser writes
// none, so nothing is stored there and its windows open as before. Places belong to this computer's screens:
// kept like the other preferences (localStorage, and this computer's preferences file, which outlives a change of
// port: lib/prefsServerSync.ts lists both slots), never in a project file.

import { definePrefSlot, readPrefSlot, writePrefSlot } from "./prefSlots";

export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  max: boolean;
}

/** Preferences ▸ Interaction: "Open separate windows where you left them". */
export const popoutPrefsSlot = definePrefSlot("qz.popoutPrefs", { restorePlaces: true });

const KEY = "qz.windowPlaces.v1";
const CAP = 40;
/** How close two windows may stand before the later one steps down and right, in physical pixels. */
const STEP = 32;

/** A plot's and a note's ids are new for every one made, so each kind also keeps a shared place: the last
 *  one moved. Every other id (a tool, Data, Analysis, Style) is stable. */
const kindOf = (id: string): string | null => (id.startsWith("plot:") ? "plot" : id.startsWith("note-") ? "note" : null);

/** `v` as a place, or null: whole numbers in sane ranges only. */
export function asPlace(v: unknown): Place | null {
  if (!v || typeof v !== "object") return null;
  const p = v as Record<string, unknown>;
  const whole = (n: unknown, lo: number, hi: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
  if (!whole(p.x, -100_000, 100_000) || !whole(p.y, -100_000, 100_000)) return null;
  if (!whole(p.w, 100, 20_000) || !whole(p.h, 100, 20_000)) return null;
  return { x: p.x, y: p.y, w: p.w, h: p.h, max: p.max === true };
}

/** What the shell last wrote into `win`, or null (a browser, a closed window). */
export function frameOf(win: Window): Place | null {
  try {
    return asPlace((win as Window & { __qzFrame?: unknown }).__qzFrame);
  } catch {
    return null;
  }
}

function remember(id: string, place: Place): void {
  const all = readPrefSlot(KEY) ?? {};
  for (const key of [id, kindOf(id)]) {
    if (key === null) continue;
    delete all[key]; // back in at the end: the oldest entry is the first one
    all[key] = place;
  }
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - CAP))) delete all[old];
  writePrefSlot(KEY, all);
}

/** Where to open `id`'s window, clear of the windows at `taken`; null: open it as usual. */
export function placeFor(id: string, taken: readonly Place[]): Place | null {
  if (!popoutPrefsSlot.load().restorePlaces) return null;
  const all = readPrefSlot(KEY) ?? {};
  const kind = kindOf(id);
  const stored = asPlace(all[id]) ?? (kind === null ? null : asPlace(all[kind]));
  if (!stored) return null;
  let { x, y } = stored;
  while (taken.some((t) => Math.abs(t.x - x) < STEP && Math.abs(t.y - y) < STEP)) {
    x += STEP;
    y += STEP;
  }
  return { ...stored, x, y };
}

/** Call the result now and then while `id`'s window is out: it stores the window's place once it CHANGES.
 *  A window never touched writes nothing, so one that was stepped aside, or pulled onto another screen
 *  because its own is unplugged, does not replace the place it was given. */
export function placeRecorder(id: string, win: Window): () => void {
  let last: string | null = null;
  return () => {
    if (!popoutPrefsSlot.load().restorePlaces) return;
    const place = frameOf(win);
    if (!place) return;
    const now = JSON.stringify(place);
    if (last !== null && now !== last) remember(id, place);
    last = now;
  };
}

/** Ask the shell to put `win` at `place` (its title is the only thing the shell hears from the page), and wait
 *  for its answer; a shell that does not answer is not waited for long. */
export function sendPlace(win: Window, place: Place): Promise<void> {
  const { x, y, w, h, max } = place;
  win.document.title = `qz-place:${x},${y},${w},${h},${max ? 1 : 0}`;
  return new Promise((resolve) => {
    let waited = 0;
    const tick = (): void => {
      if (win.closed || (win as Window & { __qzPlaced?: boolean }).__qzPlaced === true || waited >= 1500) resolve();
      else {
        waited += 30;
        setTimeout(tick, 30);
      }
    };
    tick();
  });
}
