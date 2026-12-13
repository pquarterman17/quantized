// The row window of each worksheet of a cross-worksheet correlation, and what each sheet's run reads (owner decision
// 2026-12-13). The FIRST worksheet's window is the one the "Signal range" section above sets; the SECOND's is typed here.
// Neither window is read on the other sheet. The status lines name each sheet and say how many of ITS rows are read.

import { sheetWindowLine } from "../../../lib/spectralSecondaryWindow";
import type { SignalRange } from "../../../lib/signalRange";
import type { DataStruct, Dataset } from "../../../lib/types";
import { Button } from "../../primitives";
import { NumberField } from "../../primitives/NumberField";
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
  return (
    <fieldset className="qz-signal-channels" data-testid="secondary-window">
      <legend>Row window of each worksheet</legend>
      <div className="qz-signal-smooth">
        <label>Second worksheet · first row
          <NumberField aria-label="Second worksheet first row" value={win.from} min={1} step={1} width={72} onChange={win.setFrom} />
        </label>
        <label>Second worksheet · last row
          <NumberField aria-label="Second worksheet last row" value={win.to} min={1} step={1} width={72} onChange={win.setTo} />
        </label>
        <Button size="sm" disabled={win.from === "" && win.to === ""} onClick={win.clear}>Whole sheet</Button>
      </div>
      <span className="qz-muted" data-testid="first-window-status">
        {sheetWindowLine(`First worksheet ${first.name}`, firstWindow, first.data.time.length, firstInput?.time.length ?? 0)}
      </span>
      <span className="qz-muted" data-testid="second-window-status">
        {win.problem ? win.problem : sheetWindowLine(`Second worksheet ${second.name}`, win.window, second.data.time.length, win.input?.time.length ?? 0)}
      </span>
      <span className="qz-muted">The first worksheet&apos;s window is the Signal range above; each window means rows of its own sheet only.</span>
    </fieldset>
  );
}
