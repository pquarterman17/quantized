// Fit Model > Save columns (JMP Save Columns): writes the predicted values, and
// optionally residuals and confidence-interval columns, as a new output
// worksheet beside the source (lib/fitModelColumns, store/fitModelColumns). The
// worksheet's X is the source row number; the prediction formula's text rides in
// its metadata (provisional: values + formula text, not a live formula column).

import { useState } from "react";

import { DEFAULT_SAVE_COLUMNS, type SaveColumnOptions } from "../../../lib/fitModelColumns";
import { useFitModelStore } from "../../../store/fitModel";
import { useActiveDataset } from "../../../store/useApp";
import { useReplacingName } from "../resultcommit/useReplacingName";
import { Button } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import type { FitModelState } from "./useFitModel";

export default function SaveColumnsSection({ m }: { m: FitModelState }) {
  // The options live in the Fit Model store so a reopened output can put back what it was saved with (the section mounts
  // collapsed, after the reopen); null = the defaults.
  const opts: SaveColumnOptions = useFitModelStore((s) => s.saveColumns) ?? DEFAULT_SAVE_COLUMNS;
  const setSaveColumns = useFitModelStore((s) => s.setSaveColumns);
  const active = useActiveDataset();
  const replacing = useReplacingName("fit-model-columns", active?.id);
  // What the last click DID, not what the next one would do: the banner's choice can change after the commit.
  const [saved, setSaved] = useState<"replaced" | "added" | null>(null);
  const set = (patch: Partial<SaveColumnOptions>) => { setSaveColumns({ ...opts, ...patch }); setSaved(null); };
  const save = () => { const done = replacing ? "replaced" : "added"; setSaved(m.saveColumns(opts) !== null ? done : null); };
  return (
    <div>
      <p className="qz-result-book-note">
        Adds a worksheet with the predicted values (and the options below), one row per fitted row, keyed by the
        worksheet row number. The prediction formula is stored in its metadata as text.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Checkbox checked disabled>Predicted values</Checkbox>
        <Checkbox checked={opts.residual} onChange={(residual) => set({ residual })}>Residuals</Checkbox>
        <Checkbox checked={opts.meanInterval} onChange={(meanInterval) => set({ meanInterval })}>
          Mean confidence interval (of the fitted mean)
        </Checkbox>
        <Checkbox checked={opts.individualInterval} onChange={(individualInterval) => set({ individualInterval })}>
          Individual confidence interval (prediction interval)
        </Checkbox>
      </div>
      <div style={{ marginTop: 6 }}>
        <Button size="sm" disabled={m.busy} onClick={save}>{replacing ? `Replace “${replacing}”` : "Save as worksheet"}</Button>
        {saved && <span className="qzk-ds-meta" role="status" style={{ marginLeft: 8, color: "var(--text-faint)" }}>{saved === "replaced" ? "Replaced the worksheet." : "Saved as a new worksheet."}</span>}
      </div>
    </div>
  );
}
