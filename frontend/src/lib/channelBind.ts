// How a batch (the Peak analyzer batch, batch integrate) finds the channels it recorded (a Y, and an X column or the
// sheet's own X) in ANOTHER worksheet: through the one shared comparison of lib/columnMatch.ts, so a sheet whose Y is
// in another unit (cts vs kcts), whose name is doubled, or whose own X is another quantity is REFUSED with the plain
// reason instead of going into the same table. The sheet the channels were taken from (`sourceId`) keeps its own
// column indices (a doubled name there is the user's own pick). A leaf: type-only imports. Pure.

import { bindColumn, text, xOf, xRefusal, type MatchBy } from "./columnMatch";
import type { OwnXChannels } from "./ownXChannels";
import type { DataStruct } from "./types";

export interface BoundChannels {
  yi: number;
  /** null = the sheet's own X (rows / time). */
  xi: number | null;
  /** What was not compared (channels recorded without units): said on the row. */
  notes: string[];
}

const NO_UNIT_NOTE = "unit not compared (the batch's columns were recorded without units)";

/** `ch`'s Y (and X) in `data`, the analysis view of sheet `dsId`, or the reason it cannot stand for them. */
export function bindChannels(data: DataStruct, dsId: string, ch: OwnXChannels, matchBy: MatchBy = "name"): BoundChannels | { refusal: string } {
  const own = ch.sourceId !== undefined && ch.sourceId === dsId;
  const notes: string[] = [];
  const units = ch.yUnit !== undefined;
  if (!units) notes.push(NO_UNIT_NOTE);
  let yi: number;
  if (own && data.labels[ch.yIndex] === ch.yLabel) yi = ch.yIndex;
  else {
    const hit = bindColumn({ name: ch.yLabel, unit: ch.yUnit ?? "" }, data, matchBy, ch.yIndex);
    if ("refusal" in hit) return { refusal: hit.refusal };
    yi = hit.col;
  }
  const x = bindX(data, dsId, ch, matchBy);
  if ("refusal" in x) return x;
  if (ch.xUnit === undefined && units && ch.xLabel !== null) notes.push(NO_UNIT_NOTE);
  return { yi, xi: x.xi, notes: [...new Set(notes)] };
}

/** The X column of `ch` in `data` alone (null = the sheet's own X), or why it cannot stand for it. */
export function bindX(data: DataStruct, dsId: string, ch: OwnXChannels, matchBy: MatchBy = "name"): { xi: number | null } | { refusal: string } {
  const own = ch.sourceId !== undefined && ch.sourceId === dsId;
  if (ch.xLabel !== null) {
    if (own && ch.xIndex !== null && data.labels[ch.xIndex] === ch.xLabel) return { xi: ch.xIndex };
    const hit = bindColumn({ name: ch.xLabel, unit: ch.xUnit ?? "" }, data, matchBy, ch.xIndex ?? 0);
    return "refusal" in hit ? { refusal: `X: ${hit.refusal}` } : { xi: hit.col };
  }
  if (!own && ch.xName !== undefined) {
    // The sheet's own X: its name and unit as the column list records them.
    const why = xRefusal({ name: ch.xName, unit: ch.xUnit ?? "" }, xOf({ data }), matchBy);
    if (why) return { refusal: why };
  }
  return { xi: null };
}

/** "signal (cts)", for a status line. */
export const channelText = (name: string, unit: string | undefined): string => text({ name, unit: unit ?? "" });
