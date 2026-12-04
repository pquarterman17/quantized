// The matrix items of the Map tab (the matrix bar's menu and the map's right-click menu). A matrix is a native-grid map; the items that
// need a recorded worksheet source disable WITH the reason when it is gone, changed beyond reading, or there never was one.

import type { Standing } from "../../lib/matrixSource";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { convertToBlockLaunch, convertToXyzLaunch, setLimitsLaunch, setSizeLaunch, updateFromWorksheetLaunch } from "./matrixLaunch";

/** `standing`: null when the matrix has no recorded source (an import, a gridding). */
export function matrixMenuItems(datasetId: string, standing: Standing | null): ContextMenuItem[] {
  const update =
    standing === null ? "This matrix was not made from a worksheet range, so it has no source to read again."
    : standing.kind === "current" ? "The matrix already matches its worksheet."
    : standing.kind === "changed" ? undefined
    : standing.text;
  return [
    { label: "Update from the worksheet", run: () => updateFromWorksheetLaunch(datasetId), disabled: update !== undefined, title: update ?? "Read the recorded source again: the same worksheet, columns and rows" },
    { label: "Set X and Y…", run: () => setLimitsLaunch(datasetId), title: "The first and last value of each axis; the cells do not move" },
    { label: "Set size…", run: () => setSizeLaunch(datasetId), title: "Crop, or pad with missing cells" },
    { separator: true },
    { label: "Convert to XYZ columns", run: () => convertToXyzLaunch(datasetId), title: "A new worksheet with one row per cell" },
    { label: "Convert to a worksheet block", run: () => convertToBlockLaunch(datasetId), title: "A new worksheet: Y down the first column, one column per X value" },
  ];
}
