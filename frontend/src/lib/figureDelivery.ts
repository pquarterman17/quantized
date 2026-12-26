// Where an exported figure goes. In a browser tab it is a download. On the
// desktop the bridge writes it (quantized/desktop_bridge_figure.py): the page
// sends the bytes and which project and data file the graph is about, never a
// destination. Lazy: only figure exports use it.

import type { StoreGet } from "./exportActive";
import { graphKey } from "./exportAgain";
import { api, str } from "./desktopBridge";
import { noteSaved, saveBlob } from "./download";

export type FigureSave = (blob: Blob, filename: string) => Promise<void>;

/** The graph title as one file name, or "" when it has none. */
const titleStem = (title: string): string => title.replace(/\s+/g, " ").trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");

const cancelled = (): DOMException => new DOMException("cancelled", "AbortError");

/** The saver for one export of the graph in front, read now. `quick` names the
 *  file after the graph title and shows a dialog only when the bridge has no
 *  folder; otherwise the desktop asks with a Save dialog. Undefined = the
 *  export route's own download. */
export function figureSaver(s: StoreGet, quick: boolean): FigureSave | undefined {
  const bridge = api();
  const st = s();
  const title = quick ? titleStem(st.plotTitle) : "";
  const named = (filename: string): string => (title ? `${title}${filename.slice(filename.lastIndexOf("."))}` : filename);
  if (!bridge?.write_figure) return quick ? async (blob, filename) => saveBlob(blob, named(filename)) : undefined;
  const project = st.currentProject?.path ?? "";
  const about = {
    // A project never saved has no name: its graphs are told apart by the document count.
    graph: `${project ? "" : `${st.docEpoch}|`}${graphKey(st)}`,
    project_path: project,
    source_path: st.datasets.find((d) => d.id === st.activeId)?.source?.path ?? "",
  };
  return async (blob, filename) => {
    const name = named(filename);
    const dot = name.lastIndexOf(".");
    const args = { ...about, fmt: name.slice(dot + 1), name: name.slice(0, dot) };
    let out = quick ? await bridge.write_figure!(blob, { ...args, picked: false }) : { needs_dialog: true } as Record<string, unknown>;
    if (out.needs_dialog === true) {
      const pick = await bridge.pick_figure_file!(args);
      if (str(pick.path) === null) {
        const error = str(pick.error);
        throw error === null ? cancelled() : new Error(error);
      }
      out = await bridge.write_figure!(blob, { ...args, picked: true });
    }
    if (out.ok !== true) throw new Error(str(out.cause) ?? str(out.error) ?? "the file was not written");
    noteSaved(`Saved ${str(out.path) ?? name}`);
  };
}
