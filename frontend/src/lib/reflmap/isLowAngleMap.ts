// Which datasets "Detector map to reflectivity" is offered for: a low-angle
// 2theta-omega detector map. Small and eager-safe (the Data menu asks); the
// backend (calc/refl_map_strips) makes the full checks and says why it refuses.

import type { Dataset, DataStruct } from "../types";

const KINDS: ReadonlySet<unknown> = new Set(["mesh", "snapshot", "coupled"]);
const seen = new WeakMap<DataStruct, boolean>();

function looksRight(d: DataStruct, pending: boolean): boolean {
  const md = d.metadata;
  const shape = md["map_shape"];
  const [t, o] = [d.labels.indexOf("2Theta"), d.labels.indexOf("Omega")];
  if (md["is2D"] !== true || !KINDS.has(md["mesh_kind"]) || t < 0 || o < 0 || !d.labels.includes("Intensity")) return false;
  if (!Array.isArray(shape)) return false;
  const [frames, pixels] = [Number(shape[0]), Number(shape[1])];
  if (!(frames >= 5 && pixels >= 12)) return false;
  // Rows not loaded yet: the shape and kind are all there is to go on.
  if (d.values.length !== frames * pixels) return pending;
  let inside = 0;
  for (let k = 0; k < frames; k++) {
    const om = d.values[k * pixels + (pixels >> 1)][o];
    if (!(om <= 15)) return false; // a wide-angle map
    const lo = d.values[k * pixels][t];
    const hi = d.values[(k + 1) * pixels - 1][t];
    if (lo - 1 <= 2 * om && 2 * om <= hi + 1) inside++;
  }
  return inside >= frames / 2; // the window follows 2 omega: there is a specular ridge
}

export function isLowAngleMap(ds: Dataset): boolean {
  let hit = seen.get(ds.data);
  if (hit === undefined) seen.set(ds.data, (hit = looksRight(ds.data, !!ds.pending)));
  return hit;
}

/** The map the Data menu opens on: the active one if it fits, else the first that does. */
export function reflMapTarget(datasets: readonly Dataset[], activeId: string | null): Dataset | undefined {
  return datasets.find((d) => d.id === activeId && isLowAngleMap(d)) ?? datasets.find(isLowAngleMap);
}
