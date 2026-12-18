// "Snap to" control shared by the Export dialog, Page setup and the
// Publication preview's Canvas group: ONE dropdown (groups "Aspect ratio" and
// "Standard size"), a "Lock aspect" toggle and the current ratio as text, so a
// size that was dragged or typed off-standard is visibly off and one pick
// snaps it back. The maths is lib/pageSnap.ts; the lock / chosen ratio are UI
// state only (usePageSnap) and are never saved.

import { useState } from "react";

import { DEFAULT_RATIO, RATIO_OPTIONS, SIZE_OPTIONS, positiveDim, ratioLabel, resolveSnap, sizeRatio } from "../../lib/pageSnap";
import type { PageUnit } from "../../lib/pagesetup";

export interface PageSnapState {
  /** The ratio width / height are locked to, or null (lock off, the default). */
  lock: number | null;
  /** The ratio last snapped to: what a standard size's height follows. */
  chosen: number | null;
  setLock: (r: number | null) => void;
  setChosen: (r: number | null) => void;
}

export function usePageSnap(): PageSnapState {
  const [lock, setLock] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  return { lock, chosen, setLock, setChosen };
}

export function PageSnapControl({
  width,
  height,
  unit,
  snap,
  onApply,
}: {
  width: unknown;
  height: unknown;
  unit: PageUnit;
  snap: PageSnapState;
  /** Write the snapped size (in `unit`). */
  onApply: (width: number, height: number) => void;
}) {
  const w = positiveDim(width);
  const h = positiveDim(height);
  const ratio = sizeRatio(w, h);
  const label = ratioLabel(w, h);
  const pick = (id: string) => {
    const r = resolveSnap(id, { width: w, unit, ratio: snap.lock ?? snap.chosen });
    if (!r) return;
    if (r.setsRatio) {
      snap.setChosen(r.ratio);
      if (snap.lock !== null) snap.setLock(r.ratio);
    }
    onApply(r.width, r.height);
  };
  return (
    <div className="qz-ws-row" style={{ flexWrap: "wrap", gap: 8, width: "100%" }}>
      <span className="k" title="Snap the figure to a standard aspect ratio or journal size">Snap to</span>
      <select
        className="qz-select"
        aria-label="Snap to"
        style={{ maxWidth: 150 }}
        value=""
        onChange={(e) => e.target.value && pick(e.target.value)}
      >
        <option value="">Choose...</option>
        <optgroup label="Aspect ratio">
          {RATIO_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </optgroup>
        <optgroup label="Standard size">
          {SIZE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </optgroup>
      </select>
      <label className="qz-check" title="While on, editing the width changes the height (and the reverse) to keep this ratio">
        <input
          type="checkbox"
          aria-label="Lock aspect"
          checked={snap.lock !== null}
          onChange={(e) => snap.setLock(e.target.checked ? (ratio ?? snap.chosen ?? DEFAULT_RATIO) : null)}
        />
        Lock aspect
      </label>
      <span role="status" aria-label="Current ratio" title="The figure's current width : height">
        {label ?? "preset size"}
      </span>
    </div>
  );
}
