// Which recorded transforms can be replayed on ANOTHER dataset, and the reason
// when they cannot. Used by "Repeat last action" (lib/repeatTransform.ts) before
// anything runs, so a selection with one bad dataset creates nothing.
//
// A replay is well defined when the recorded settings still mean the same thing
// on the target. Settings that address a column by position or name (spectrogram
// channel, stack channels, split column, a SIMS reference or kept species) do
// not mean anything on a sheet that lacks that column, so it is refused here
// with the column named. Settings with no column (transpose, SIMS smoothing and
// calibration) always replay.
//
// NEVER REPEATABLE, refused with a reason by `repeatableTransform` returning
// null (so the chord says it can't be repeated):
// - unstack: it addresses three columns plus an aggregate; not offered yet.
// - promote / metaclean: they edit the dataset in place, not an output.
// - a running pipeline replay: not something the user just did.

import { channelLetter } from "./formula";
import type { TransformParams } from "./transformRun";
import { resolveSplitColumn } from "./splitTextColumn";
import type { Dataset } from "./types";

const norm = (s: string): string => s.trim().toLowerCase();

/** The columns (by position) a single-input replay reads, for the same-meaning check below. */
function readColumns(p: TransformParams): number[] {
  switch (p.op) {
    case "stack":
    case "fillmissing":
    case "standardize":
      return p.channels;
    case "sigop": {
      // An inverse FFT names its magnitude and phase columns in its arguments.
      const named = [p.args.magnitudeChannel, p.args.phaseChannel].filter((c): c is number => typeof c === "number");
      return [...p.channels, ...named];
    }
    case "dedupe":
      return p.keys.filter((k): k is number => typeof k === "number" && k >= 0);
    case "spectrogram":
      return [p.channel];
    default:
      return [];
  }
}

/** The reason the columns `p` reads, recorded on `source`, are not the same columns on `ds` (another name or
 *  another unit at that position: a repeat addresses them by position and would read a different quantity), or
 *  null. Units are compared only where both sheets state one. */
export function meaningRefusal(p: TransformParams, source: Dataset | null | undefined, ds: Dataset): string | null {
  if (!source || source.id === ds.id) return null;
  for (const c of readColumns(p)) {
    const was = { name: source.data.labels[c], unit: (source.data.units[c] ?? "").trim() };
    const now = { name: ds.data.labels[c], unit: (ds.data.units[c] ?? "").trim() };
    if (was.name === undefined || now.name === undefined) continue; // absence is replayRefusal's
    const show = (v: { name: string; unit: string }) => (v.unit ? `${v.name} (${v.unit})` : v.name);
    if (norm(was.name) !== norm(now.name) || (was.unit && now.unit && was.unit !== now.unit)) {
      return `"${ds.name}" column ${channelLetter(c)} is ${show(now as { name: string; unit: string })}, but the repeated step read ${show(was as { name: string; unit: string })} there ("${source.name}")`;
    }
  }
  return null;
}

/** The reason `p` can't be replayed on `ds`, or null when it can. */
export function replayRefusal(p: TransformParams, ds: Dataset): string | null {
  const labels = ds.data.labels;
  const missing = (col: number) => `"${ds.name}" has no column ${channelLetter(col)} (it has ${labels.length})`;
  const named = (name: string) => `"${ds.name}" has no column named "${name}"`;
  switch (p.op) {
    case "spectrogram":
      return p.channel < labels.length ? null : missing(p.channel);
    case "stack":
    case "fillmissing":
    case "standardize":
    case "dedupe": {
      const bad = readColumns(p).find((c) => c < 0 || c >= labels.length);
      return bad === undefined ? null : missing(bad);
    }
    case "split":
      if (p.colName !== undefined) return resolveSplitColumn(ds.data, p.col, p.colName) === null ? named(p.colName) : null;
      return p.col < labels.length ? null : missing(p.col);
    case "sims": {
      const need = [p.normalization?.reference, ...(p.background?.keep ?? [])].filter((n): n is string => !!n);
      const gone = need.find((n) => !labels.includes(n));
      return gone === undefined ? null : named(gone);
    }
    default:
      return null;
  }
}
