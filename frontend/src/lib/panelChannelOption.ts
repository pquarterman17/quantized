// The window's "One panel per channel" option (the toggle in the first cell's header, store/panelChannelSplit.ts): the pure
// split / merge of a panel's cells. Apart from lib/panelChannelCells.ts, which the always-loaded store and .dwk reader import,
// because only the lazy window tree and its toggle need these.

import { channelAt, normalizedCells, plotted, type PanelCells } from "./panelChannelCells";
import type { Dataset } from "./types";

/** The panel with the option turned ON: every cell not yet bound to a channel is replaced by one cell per plotted channel. */
export function splitPanel(panel: PanelCells, datasets: readonly Dataset[]): PanelCells {
  const out: string[] = [];
  const channels: (number | null)[] = [];
  const origin: (number | null)[] = [];
  panel.datasetIds.forEach((id, i) => {
    const held = channelAt(panel, i);
    const chs = held === null ? plotted(datasets.find((d) => d.id === id)) : [held];
    // the cell's override goes to the FIRST channel cell it splits into
    (held === null && chs.length >= 2 ? chs : [held]).forEach((ch, k) => {
      out.push(id);
      channels.push(ch);
      origin.push(k === 0 ? i : null);
    });
  });
  return normalizedCells(out, channels, origin);
}

/** The panel with the option turned OFF: the cells of one sheet bound to a channel become ONE cell at the first one's place. */
export function mergePanel(panel: PanelCells): PanelCells {
  const out: string[] = [];
  const origin: number[] = [];
  const seenSplit = new Set<string>();
  panel.datasetIds.forEach((id, i) => {
    if (channelAt(panel, i) !== null) {
      if (seenSplit.has(id)) return;
      seenSplit.add(id);
    }
    out.push(id);
    origin.push(i); // the merged cell keeps the FIRST channel cell's override
  });
  return { datasetIds: out, origin };
}

/** Whether any cell is bound to a channel (the option reads "on"). */
export const isChannelSplit = (panel: { cellChannels?: readonly (number | null)[] } | undefined): boolean =>
  !!panel?.cellChannels?.some((c) => c !== null);

/** The option as the layout really is: "on" (every sheet that plots several channels has them in cells of their own), "off"
 *  (no cell is bound to a channel) or "mixed" (some cell is bound while a cell still overlays several channels of its sheet, as
 *  after a curve is dropped into a window of merged sheets). The box shows "mixed" as indeterminate, never as ticked. */
export function channelSplitState(panel: PanelCells | undefined, datasets: readonly Dataset[]): "on" | "off" | "mixed" {
  if (!isChannelSplit(panel)) return "off";
  const overlaying = panel!.datasetIds.some((id, i) => channelAt(panel!, i) === null && plotted(datasets.find((d) => d.id === id)).length >= 2);
  return overlaying ? "mixed" : "on";
}

/** Whether any of `datasets` plots several channels (the option has something to split). */
export const canSplitChannels = (datasets: readonly Dataset[]): boolean => datasets.some((d) => plotted(d).length >= 2);
