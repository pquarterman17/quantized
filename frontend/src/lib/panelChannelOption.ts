// The window's "One panel per channel" option (the toggle in the first cell's header, store/panelChannelSplit.ts): the pure
// split / merge of a panel's cells. Apart from lib/panelChannelCells.ts, which the always-loaded store and .dwk reader import,
// because only the lazy window tree and its toggle need these.

import { channelAt, normalizedCells, plotted, type PanelCells } from "./panelChannelCells";
import type { Dataset } from "./types";

/** The panel with the option turned ON: every cell not yet bound to a channel is replaced by one cell per plotted channel. */
export function splitPanel(panel: PanelCells, datasets: readonly Dataset[]): PanelCells {
  const out: string[] = [];
  const channels: (number | null)[] = [];
  panel.datasetIds.forEach((id, i) => {
    const held = channelAt(panel, i);
    const chs = held === null ? plotted(datasets.find((d) => d.id === id)) : [held];
    for (const ch of held === null && chs.length >= 2 ? chs : [held]) {
      out.push(id);
      channels.push(ch);
    }
  });
  return normalizedCells(out, channels);
}

/** The panel with the option turned OFF: the cells of one sheet bound to a channel become ONE cell at the first one's place. */
export function mergePanel(panel: PanelCells): PanelCells {
  const out: string[] = [];
  const seenSplit = new Set<string>();
  panel.datasetIds.forEach((id, i) => {
    if (channelAt(panel, i) !== null) {
      if (seenSplit.has(id)) return;
      seenSplit.add(id);
    }
    out.push(id);
  });
  return { datasetIds: out };
}

/** Whether any cell is bound to a channel (the option reads "on"). */
export const isChannelSplit = (panel: { cellChannels?: readonly (number | null)[] } | undefined): boolean =>
  !!panel?.cellChannels?.some((c) => c !== null);

/** Whether any of `datasets` plots several channels (the option has something to split). */
export const canSplitChannels = (datasets: readonly Dataset[]): boolean => datasets.some((d) => plotted(d).length >= 2);
