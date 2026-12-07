// The complex-column entries of the worksheet column menu (W23): Combine two real columns, Split a complex one, and Plot
// of its parts (Real is the column itself, named Re(Z); Imaginary, Magnitude and Phase get a part column named for what
// it shows). Pure builder; the operations load on click (store/complexOps.ts).

import { isComplexColumn, type ComplexPartName } from "../../../lib/complexColumn";
import { columnTypeOf } from "../../../lib/cellText";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { WorksheetView } from "./useWorksheetView";

const PLOTS: [ComplexPartName, string, string][] = [
  ["re", "Plot real part", "The real part, named Re(Z)"],
  ["im", "Plot imaginary part", "A column named Im(Z) follows the complex column"],
  ["abs", "Plot magnitude", "A column named |Z| follows the complex column"],
  ["deg", "Plot phase (degrees)", "A column named arg(Z) (deg), in (-180, 180]; 0 + 0i has no phase"],
  ["rad", "Plot phase (radians)", "A column named arg(Z) (rad), in (-pi, pi]; 0 + 0i has no phase"],
];

const ops = () => runLazy("Loading complex columns…", () => import("../../../store/complexOps"));

export function complexItems(ds: Dataset, targets: readonly number[], view: WorksheetView): ContextMenuItem[] {
  const cols = targets.filter((c) => c >= 0);
  const complex = cols.filter((c) => isComplexColumn(ds, c));
  if (complex.length === 1 && cols.length === 1) {
    const col = complex[0];
    return [
      { separator: true },
      ...PLOTS.map(([part, label, title]): ContextMenuItem => ({
        label,
        title,
        run: () => void ops().then((m) => {
          const at = m.ensurePartColumn(ds.id, col, part);
          if (at !== null) view.plotCols([at], "replace");
        }, onLoadFailure),
      })),
      { label: "Split into real and imaginary", title: "Two real columns, one undo step", run: () => void ops().then((m) => m.splitComplex(ds.id, col), onLoadFailure) },
    ];
  }
  if (cols.length === 2 && cols.every((c) => c < ds.data.labels.length - (ds.formulas?.length ?? 0) && columnTypeOf(ds, c) === "number")) {
    return [
      { separator: true },
      {
        label: "Combine as complex column",
        title: "The first selected column is the real part, the second the imaginary part; one undo step",
        run: () => void ops().then((m) => m.combineComplex(ds.id, cols[0], cols[1]), onLoadFailure),
      },
    ];
  }
  return [];
}
