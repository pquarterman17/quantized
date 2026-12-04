// The matrix items of the Map tab (the matrix bar's menu and the map's right-click menu). A matrix is a native-grid map; the items that
// need a recorded worksheet source disable WITH the reason when it is gone, changed beyond reading, or there never was one.

import type { Standing } from "../../lib/matrixSource";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { onLoadFailure, runLazy } from "../../lib/runLazy";

// One lazy module for every matrix action and question (store/matrixDialogs.ts): code loads on first use.
const lazily = (f: (m: typeof import("../../store/matrixDialogs")) => unknown) => () =>
  void runLazy("Loading matrix tools…", () => import("../../store/matrixDialogs")).then((m) => void f(m), onLoadFailure);

/** `standing`: null when the matrix has no recorded source (an import, a gridding). */
export function matrixMenuItems(datasetId: string, standing: Standing | null): ContextMenuItem[] {
  const update =
    standing === null ? "This matrix was not made from a worksheet range, so it has no source to read again."
    : standing.kind === "current" ? "The matrix already matches its worksheet."
    : standing.kind === "changed" ? undefined
    : standing.text;
  return [
    { label: "Update from the worksheet", run: lazily((m) => m.updateFromWorksheet(datasetId)), disabled: update !== undefined, title: update ?? "Read the recorded source again: the same worksheet, columns and rows" },
    { label: "Set X and Y…", run: lazily((m) => m.setLimitsAsking(datasetId)), title: "The first and last value of each axis; the cells do not move" },
    { label: "Set size…", run: lazily((m) => m.setSizeAsking(datasetId)), title: "Crop, or pad with missing cells" },
    { separator: true },
    { label: "Convert to XYZ columns", run: lazily((m) => m.convertToXyz(datasetId)), title: "A new worksheet with one row per cell" },
    { label: "Convert to a worksheet block", run: lazily((m) => m.convertToBlock(datasetId)), title: "A new worksheet: Y down the first column, one column per X value" },
  ];
}
