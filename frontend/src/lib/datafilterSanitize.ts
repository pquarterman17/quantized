// The lazy-only half of lib/datafilter.ts (bundle diet slice 16): the `.dwk`
// filter sanitizer. Only the lazy workspace codec calls it, while the eager
// plot path needs just the row predicates, so the code moved here verbatim
// and lib/datafilter.ts re-exports it with `export *` - importers are
// unchanged, and Rollup bundles this file with the lazy chunks that use it.
// architecture.test.ts ("re-exported lazy half") keeps eager modules off it.
//
// A project can hold conditions (lib/filterEngine.ts): the reader of a project (workspaceDatasetParse.ts) imports the engine, which
// registers itself with the eager row reader. It is NOT imported here: the eager datafilter.ts re-exports this file, and a side-effect
// import would keep the engine in the first-paint bundle.

import { isActive } from "./datafilter";
import { filterNeedsNewFile } from "./workspaceValueGates";
import type { ColumnFilter, DataFilter } from "./types";

const OPS = new Set(["lt", "gt", "ne", "ge", "le", "eq", "btw", "empty", "full", "is", "isnt", "has", "starts", "in"]);
const TEXT_OPS = new Set(["is", "isnt", "has", "starts", "in", "empty", "full"]);
const MAX_GROUP = 99;
const MAX_TEXTS = 200;
const MAX_TEXT = 200;

const text = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= MAX_TEXT;

/** Validate a candidate filter (from a .dwk) into well-formed predicates for a
 *  dataset with `nChannels` channels. Drops entries with an out-of-range column,
 *  a bad kind, or no usable bound/values. */
export function sanitizeFilter(candidate: unknown, nChannels: number): DataFilter {
  if (!Array.isArray(candidate)) return [];
  const out: DataFilter = [];
  for (const c of candidate) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const col = o.col;
    if (typeof col !== "number" || !Number.isInteger(col) || col < -1 || col >= nChannels) continue;
    let f: ColumnFilter | null = null;
    if (o.kind === "range") {
      f = { col, kind: "range" };
      if (typeof o.min === "number" && Number.isFinite(o.min)) f.min = o.min;
      if (typeof o.max === "number" && Number.isFinite(o.max)) f.max = o.max;
      if (!isActive(f)) f = null;
    } else if (o.kind === "set") {
      const values = Array.isArray(o.values)
        ? o.values.filter((v): v is number => typeof v === "number" && Number.isFinite(v))
        : [];
      if (values.length) f = { col, kind: "set", values };
    } else if (o.kind === "cond" && typeof o.op === "string" && OPS.has(o.op)) {
      const op = o.op as NonNullable<ColumnFilter["op"]>;
      f = { col, kind: "cond", op };
      if (o.tname !== undefined) {
        // A text sidecar column is named, never numbered, and takes text tests only.
        if (col !== -1 || !text(o.tname) || !TEXT_OPS.has(op)) continue;
        f.tname = o.tname;
      }
      if (op === "lt" || op === "gt" || op === "ne" || op === "ge" || op === "le" || op === "eq" || op === "btw") {
        if (typeof o.a === "number" && Number.isFinite(o.a)) f.a = o.a;
        else f = null;
        if (f && op === "btw") {
          if (typeof o.b === "number" && Number.isFinite(o.b)) f.b = o.b;
          else f = null;
        }
      } else if (op === "is" || op === "isnt" || op === "has" || op === "starts") {
        if (text(o.text)) f.text = o.text;
        else f = null;
      } else if (op === "in") {
        const texts = Array.isArray(o.texts) ? o.texts.filter(text).slice(0, MAX_TEXTS) : [];
        if (texts.length) f.texts = texts;
        else f = null;
      }
    }
    if (!f) continue;
    if (o.off === true) f.off = true;
    if (typeof o.g === "number" && Number.isInteger(o.g) && o.g > 0 && o.g <= MAX_GROUP) f.g = o.g;
    out.push(f);
  }
  return out;
}

/** The filter as the file holds it: a filter the old window could have written is written in its old form (no group key), so v0.46.0 opens it. */
export function filterForSave(filter: DataFilter): DataFilter {
  return filterNeedsNewFile(filter) ? filter : filter.map(({ g: _g, ...rest }) => rest);
}
