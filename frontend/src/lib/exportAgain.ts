// Each graph's last export from the Export figure window: Quick export repeats
// its settings, in the preferred format, on the graph as it is NOW. In memory
// only (not part of the project).

import { noteFigureFormat } from "./quickExportPrefs";

export interface LastFigureExport {
  fmt: string;
  /** Export again with the same settings in `fmt`, asking nothing. */
  run: (fmt: string) => unknown;
}

interface GraphState {
  focusedWindowId: string | null;
  activeId: string | null;
  datasets: readonly { id: string; name: string }[];
}

const last = new Map<string, LastFigureExport>();

/** The graph in front: its window and data (and the data's name, as ids can return in another project). */
export const graphKey = (s: GraphState): string => `${s.focusedWindowId ?? ""}|${s.activeId ?? ""}|${s.datasets.find((d) => d.id === s.activeId)?.name ?? ""}`;

export function rememberFigureExport(s: GraphState, record: LastFigureExport): void {
  last.set(graphKey(s), record);
  noteFigureFormat(record.fmt);
}
export const lastFigureExport = (s: GraphState): LastFigureExport | null => last.get(graphKey(s)) ?? null;
export const forgetFigureExports = (): void => last.clear();
