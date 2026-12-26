// "Export figure again as <format>": the last figure export of each graph, so it
// can be repeated in one step on the graph as it is NOW. In memory only (not part
// of the project). Eager (the File menu names the format): keep it tiny.

export interface LastFigureExport {
  fmt: string;
  run: () => unknown;
}

export interface GraphState {
  focusedWindowId: string | null;
  activeId: string | null;
  datasets: readonly { id: string; name: string }[];
}

export const last = new Map<string, LastFigureExport>();

/** The graph in front: its window and data (and the data's name, as ids can return in another project). */
export const graphKey = (s: GraphState): string => `${s.focusedWindowId ?? ""}|${s.activeId ?? ""}|${s.datasets.find((d) => d.id === s.activeId)?.name ?? ""}`;
export const lastFigureExport = (s: GraphState): LastFigureExport | null => last.get(graphKey(s)) ?? null;
export const forgetFigureExports = (): void => last.clear();

export * from "./exportAgainDeferred";
