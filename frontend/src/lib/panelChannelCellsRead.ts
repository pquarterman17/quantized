// Reading a persisted panel's cells (the .dwk boundary). Split out of `panelChannelCells.ts`: only lazy readers call it.

import { normalizedCells, type PanelCells } from "./panelChannelCells";

/** A persisted panel's cells (the .dwk boundary): ids that name a live dataset, each with its channel if it is a
 *  non-negative integer; a stale id takes its channel with it. */
export function sanitizePanelCells(rawIds: unknown, rawChannels: unknown, dsIds: ReadonlySet<string>): PanelCells {
  const ids = Array.isArray(rawIds) ? rawIds : [];
  const chans = Array.isArray(rawChannels) ? rawChannels : [];
  const out: string[] = [];
  const channels: (number | null)[] = [];
  ids.forEach((id, i) => {
    if (typeof id !== "string" || !dsIds.has(id)) return;
    const c = chans[i];
    out.push(id);
    channels.push(typeof c === "number" && Number.isInteger(c) && c >= 0 ? c : null);
  });
  return normalizedCells(out, channels);
}
