// The half of `./panelChannelCells` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./panelChannelCells` re-exports it, so importers name that module.

import type { Dataset } from "./types";

/** The header of a cell: the sheet's name, and `· channel` when the cell is split to one Y channel. The screen's cell header and the
 *  exported panel's title are both this, so a file reads as the window does. */
export const cellTitleText = (ds: Pick<Dataset, "name" | "data">, channel: number | null): string =>
  channel === null ? ds.name : `${ds.name} · ${ds.data.labels[channel] ?? `ch ${channel + 1}`}`;
