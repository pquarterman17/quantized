// The `.dwk` sanitizer of lib/techniqueViewMemory.ts, moved verbatim (bundle diet slice 40): only the
// workspace parse and the load body call it, both from lazy chunks. Importers name this module directly.
import { isAxisScale } from "./plotview";
import { isFiniteNumber, isString, numKeyedRecord } from "./sanitizeRecord";
import { isValidTechnique } from "./techniqueDefaults";
import { stripLogOffset, type TechniqueViewMemory, type TechniqueViewMemoryMap } from "./techniqueViewMemory";
import type { SeriesStyle } from "./types";

// ── `.dwk` / untrusted-boundary sanitizer (wired by lib/workspace.ts) ──────
//
// Every map here is genuinely CHANNEL-indexed and read by numeric index or
// through `Number(key)` above, so all three go through
// `lib/sanitizeRecord.numKeyedRecord` — keys normalized, values validated.
// That is the one key policy this file has ever had (its former private
// `strRecord`/`numRecord` both did `out[Number(k)] = val`); `keyedRecord`'s
// verbatim keys belong to the string-keyed callers, not here.

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function numArray(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isFinite(n)) : [];
}

/** Same structural-passthrough convention `lib/plotview.ts`'s `sanitizeView`
 *  uses for `seriesStyles` -- no deep per-field validation of `SeriesStyle`,
 *  just an object-shape check. A stale/hand-edited entry degrades to `{}`. */
function styleRecord(v: unknown): Record<number, SeriesStyle> {
  return typeof v === "object" && v !== null ? (v as Record<number, SeriesStyle>) : {};
}

function sanitizeEntry(v: unknown): TechniqueViewMemory | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  return {
    xKey: numOrNull(o.xKey),
    yKeys: Array.isArray(o.yKeys) ? numArray(o.yKeys) : null,
    yScale: isAxisScale(o.yScale) ? o.yScale : "linear",
    xScale: isAxisScale(o.xScale) ? o.xScale : "linear",
    // Finding 5, belt-and-suspenders: a hand-edited or pre-fix `.dwk` could
    // still carry a `logOffset` in a technique memory entry -- strip it on
    // the read boundary too, not just at capture.
    seriesStyles: stripLogOffset(styleRecord(o.seriesStyles)),
    seriesLabels: numKeyedRecord(o.seriesLabels, isString),
    seriesOrder: Array.isArray(o.seriesOrder) ? numArray(o.seriesOrder) : null,
    errKeys: numKeyedRecord(o.errKeys, isFiniteNumber),
    hiddenChannels: numArray(o.hiddenChannels),
    labels: numKeyedRecord(o.labels, isString),
  };
}

/** Validate a persisted `.dwk` `techniqueViewMemory` map -- additive-
 *  optional (absent on a legacy doc -> `{}`), never throws. A `"generic"`
 *  key or an unrecognized technique string is dropped (owner decision:
 *  generic never carries memory; a future-toolbox tag from a newer app
 *  version degrades to no memory for it rather than a crash). */
export function sanitizeTechniqueViewMemory(v: unknown): TechniqueViewMemoryMap {
  if (typeof v !== "object" || v === null) return {};
  const out: TechniqueViewMemoryMap = {};
  for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
    if (key === "generic" || !isValidTechnique(key)) continue;
    const entry = sanitizeEntry(val);
    if (entry) out[key] = entry;
  }
  return out;
}
