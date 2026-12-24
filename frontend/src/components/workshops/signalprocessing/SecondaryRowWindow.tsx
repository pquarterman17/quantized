// The window of each worksheet of a cross-worksheet correlation, and what each sheet's run reads (owner decisions
// 2026-12-13). The FIRST worksheet's window is the one the "Signal range" section above sets; the SECOND's is typed here:
// its worksheet rows, or an X span in ITS OWN X units (named, with the unit), plus rows picked on that sheet. Neither window
// is read on the other sheet. The status lines name each sheet and say how many of ITS rows are read.

import { sheetWindowLine } from "../../../lib/spectralSecondaryWindow";
import type { SignalRange } from "../../../lib/signalRange";
import { xUnitOf } from "../../../lib/transformResample";
import type { DataStruct, Dataset } from "../../../lib/types";
import { Button } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
import { columnName } from "../analysisselection/plotXGuard";
import type { SecondaryWindow } from "./useSecondaryWindow";

interface Props {
  first: Dataset;
  firstWindow: SignalRange | undefined;
  /** The rows the run reads from the first worksheet. */
  firstInput: DataStruct | undefined;
  second: Dataset;
  win: SecondaryWindow;
}

export default function SecondaryRowWindow({ first, firstWindow, firstInput, second, win }: Props) {
  const xName = columnName(second, null);
  const xUnit = xUnitOf(second.data);
  const xLabel = `${xName}${xUnit ? ` (${xUnit})` : ""}`;
  const empty = win.window === undefined && win.from === "" && win.to === "" && win.xFrom === "" && win.xTo === "";
  return (
    <fieldset className="qz-signal-channels qz-correlation-inputs" data-testid="secondary-window">
      <legend>Window of each worksheet</legend>
      <div className="qz-signal-smooth" role="group" aria-label="Second worksheet window kind">
        <Button size="sm" variant={win.kind === "rows" ? "primary" : "ghost"} aria-pressed={win.kind === "rows"} onClick={() => win.setKind("rows")}>Second worksheet rows</Button>
        <Button size="sm" variant={win.kind === "x" ? "primary" : "ghost"} aria-pressed={win.kind === "x"} onClick={() => win.setKind("x")}>Second worksheet X values</Button>
      </div>
      <div className="qz-signal-smooth">
        {win.kind === "rows" ? (
          <>
            <label>Second worksheet · first row
              <NumberField aria-label="Second worksheet first row" value={win.from} min={1} step={1} width={72} onChange={win.setFrom} />
            </label>
            <label>Second worksheet · last row
              <NumberField aria-label="Second worksheet last row" value={win.to} min={1} step={1} width={72} onChange={win.setTo} />
            </label>
          </>
        ) : (
          <>
            <label>Second worksheet · X from ({xLabel})
              <NumberField aria-label="Second worksheet X from" value={win.xFrom} step="any" width={96} onChange={win.setXFrom} />
            </label>
            <label>Second worksheet · X to ({xLabel})
              <NumberField aria-label="Second worksheet X to" value={win.xTo} step="any" width={96} onChange={win.setXTo} />
            </label>
          </>
        )}
        <Button size="sm" disabled={win.selectable === 0}
          title={win.selectable === 0 ? `Select rows in the worksheet ${second.name} first (the rows selected now belong to another worksheet, or none)` : undefined}
          onClick={win.pickSelected}>{win.selectable ? `Use the ${win.selectable} selected row${win.selectable === 1 ? "" : "s"}` : "Use selected rows"}</Button>
        <Button size="sm" disabled={!win.picked} onClick={win.clearPicked}>Clear picked rows</Button>
        <Button size="sm" disabled={empty} onClick={win.clear}>Whole sheet</Button>
      </div>
      <span className="qz-muted">
        {win.kind === "x" ? `X values are typed in ${second.name}'s own X (${xLabel}); the graph's X is never read here.` : "Rows are 1-based worksheet rows of the second worksheet."}
      </span>
      <span className="qz-muted" data-testid="first-window-status">
        {sheetWindowLine(`First worksheet ${first.name}`, firstWindow, first.data.time.length, firstInput?.time.length ?? 0, xUnitOf(first.data))}
      </span>
      <span className="qz-muted" data-testid="second-window-status">
        {win.problem ? win.problem : sheetWindowLine(`Second worksheet ${second.name}`, win.window, second.data.time.length, win.input?.time.length ?? 0, xUnit)}
      </span>
      <span className="qz-muted">The first worksheet&apos;s window is the Signal range above; each window means rows or X values of its own sheet only.</span>
    </fieldset>
  );
}
