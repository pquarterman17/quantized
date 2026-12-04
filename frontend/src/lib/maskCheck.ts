// The mask sidecar's seal (W25): what keeps a release that does not move it from handing the next one a WRONG number.
//
// A masked cell is a NaN cell whose number waits in `__quantized_masked_cells` (lib/cellMask.ts), indexed by SOURCE row,
// and hidden rows ride the same sidecar. v0.46.0 keeps the key but does not know it moves with the rows, so a row
// deleted, inserted or sorted THERE moves the data and leaves the sidecar where it was; "only while the cell is blank"
// would then restore a NEIGHBOUR's number. So every write stamps a check beside the sidecar and every read compares it:
//
//   - at WRITE (`sealMasks`, in `serializeWorkspace`, the one place every save, autosave and recovery copy goes through):
//     stale entries (the cell holds a number again) are dropped, then `__quantized_masked_cells_check` records the row
//     count, a hash of the `time` column's values (the row order) and a hash of the blank pattern of the masked columns;
//   - at READ (`verifyMasks`, in `parseWorkspaceDataset`): a missing or different check removes the whole sidecar (the
//     cells stay blank, hidden rows show again) and says so in the load warnings. Never a guess.
//
// An older release's edit that moves no row (another column's number, a title) changes none of the three, so the masks
// stay. Hashing is FNV-1a over the values' bits; `NaN` is one pattern whatever its payload.

import type { DataStruct } from "./types";

const KEY = "__quantized_masked_cells"; // = lib/cellMask.CELL_MASK_KEY (not imported: that module is worksheet-only code)
const CHECK = "__quantized_masked_cells_check";

const bits = new DataView(new ArrayBuffer(8));
const mix = (h: number, w: number) => Math.imul(h ^ w, 16777619) >>> 0;

/** `rows:hash` of the row order and of the masked columns' blank pattern. */
function checkOf(data: DataStruct, cols: readonly number[]): string {
  let h = 2166136261;
  for (const v of data.time) {
    bits.setFloat64(0, Number.isNaN(v) ? Number.NaN : v);
    h = mix(mix(h, Number.isNaN(v) ? 0x7ff80000 : bits.getUint32(0)), Number.isNaN(v) ? 0 : bits.getUint32(4));
  }
  for (const c of cols) {
    h = mix(h, c + 1);
    for (const row of data.values) h = mix(h, Number.isNaN(row[c] ?? Number.NaN) ? 1 : 2);
  }
  return `${data.time.length}:${h.toString(16)}`;
}

const channels = (side: Record<string, unknown>): number[] =>
  Object.keys(side).map(Number).filter((c) => c >= 0).sort((a, b) => a - b);

/** `data` as it is WRITTEN: stale entries dropped and the check stamped; the same object when there is no sidecar. */
export function sealMasks(data: DataStruct): DataStruct {
  const side = data.metadata?.[KEY] as Record<string, unknown> | undefined;
  if (!side || typeof side !== "object") return data;
  const live: Record<string, unknown> = {};
  for (const [col, cells] of Object.entries(side)) {
    const c = Number(col);
    if (!Array.isArray(cells)) continue;
    if (c < 0) live[col] = cells; // the hidden rows
    else {
      const kept = cells.map((v, r) => ((typeof v === "number" || (typeof v === "string" && v !== "")) && Number.isNaN(data.values[r]?.[c] ?? Number.NaN) ? v : ""));
      if (kept.some((v) => v !== "")) live[col] = kept;
    }
  }
  const { [KEY]: _side, [CHECK]: _old, ...rest } = data.metadata;
  if (Object.keys(live).length === 0) return { ...data, metadata: rest };
  return { ...data, metadata: { ...rest, [KEY]: live, [CHECK]: checkOf(data, channels(live)) } };
}

/** `data` as it is READ: the check is removed from memory; a sidecar without a matching check is removed too, with one
 *  warning in `notes` naming the sheet. */
export function verifyMasks(data: DataStruct, label: string, notes?: string[]): DataStruct {
  const side = data.metadata?.[KEY] as Record<string, unknown> | undefined;
  const { [CHECK]: stamp, ...rest } = data.metadata ?? {};
  if (!side || typeof side !== "object") return stamp === undefined ? data : { ...data, metadata: rest };
  if (stamp === checkOf(data, channels(side))) return { ...data, metadata: { ...rest, [KEY]: side } };
  const { [KEY]: _gone, ...without } = rest;
  let n = 0;
  let t = 0;
  for (const [col, cells] of Object.entries(side)) {
    if (Number(col) < 0 || !Array.isArray(cells)) continue;
    n += cells.filter((v) => typeof v === "number").length;
    t += cells.filter((v) => typeof v === "string" && v !== "").length;
  }
  const lost = (k: number, what: string) => `${k} ${what} cell${k === 1 ? "" : "s"}`;
  notes?.push(
    n + t > 0
      ? `Sheet ${label}: the ${n > 0 ? `numbers of ${lost(n, "masked")}${t > 0 ? " and " : ""}` : ""}${t > 0 ? `text of ${lost(t, "text")}` : ""} ${n + t === 1 ? "was" : "were"} dropped, because the rows were changed in an older version.`
      : `Sheet ${label}: hidden rows were shown again, because the rows were changed in an older version.`,
  );
  return { ...data, metadata: without };
}
