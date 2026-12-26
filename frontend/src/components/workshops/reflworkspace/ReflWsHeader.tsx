// Reflectometry workspace: the header. Title and "Alpha", the status chip (drawn by the results pane into `chipHost`) with the
// reduced chi-squared beside it, Undo, Reset, and Run fit with its options. Back to plot belongs to the classic layout only.

import { useState } from "react";

import HelpButton from "../../primitives/HelpButton";
import { chiText } from "./reflWsHeaderText";
import { reset, undo, useReflUndo } from "./reflWsUndo";
import { RunButton } from "./RunBar";
import RunOptions from "./RunOptions";
import type { DreamEstimate } from "./useDreamEstimate";
import type { ReflWsRun } from "./useReflWsRun";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN } from "../../../lib/glyphPaths";
import { CHEVRON_UP } from "../../../lib/glyphPathsPanels";

export default function ReflWsHeader({
  hosted,
  onClose,
  run,
  canRun,
  why,
  hasModel,
  startingChi2,
  setChipHost,
  estimate,
  onOptions,
}: {
  hosted: boolean;
  onClose: () => void;
  run: ReflWsRun;
  canRun: boolean;
  why: string | null;
  hasModel: boolean;
  startingChi2: number | null;
  setChipHost: (el: HTMLElement | null) => void;
  estimate: DreamEstimate;
  /** The options band opened or closed (the estimate is asked only while it is open). */
  onOptions: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const steps = useReflUndo((s) => s.past);
  const base = useReflUndo((s) => s.base);
  const last = steps[steps.length - 1];
  const chi = chiText({ running: run.busy, result: run.result, stale: run.stale, startingChi2 });
  const toggle = (): void => {
    onOptions(!open);
    setOpen(!open);
  };
  return (
    <>
      <header className="qzk-wsw-head">
        <h1 id="refl-ws-title" className={hosted ? "qzk-wsw-vh" : undefined}>Reflectometry</h1>
        <span className="qzk-wsw-alpha" title="Not final, but ready to try.">Alpha</span>
        {hasModel && (
          <span className="qzk-wsw-run-strip">
            <span className="qzk-wsw-chip" ref={setChipHost} />
            {chi && (
              <span className="qzk-wsw-chi" data-testid="ws-chi" data-kind={chi.kind} title={chi.title}>
                {chi.text}
              </span>
            )}
          </span>
        )}
        <span className="qzk-wsw-sp" />
        {hasModel && (
          <>
            <Button type="button" disabled={!last || run.busy} onClick={() => undo()} title={last ? `Go back one step: ${last.label}. Ctrl+Z` : "Nothing to undo."}>
              Undo
            </Button>
            <Button type="button" disabled={!base || run.busy} onClick={() => reset()} title={base ? "Back to the values before your first fit. Undo brings the fit back." : "Available after the first fit."}>
              Reset to start values
            </Button>
            <span className="qzk-wsw-runsplit">
              <RunButton run={run} canRun={canRun} whyNot={why} />
              <Button
                type="button"
                aria-expanded={open}
                aria-label="Fit options"
                title="How the fit starts, how long it may run, and whether to estimate the uncertainty."
                onClick={toggle}
              >
                {open ? <Icon d={CHEVRON_UP} /> : <Icon d={CHEVRON_DOWN} />}
              </Button>
            </span>
          </>
        )}
        <HelpButton topic="refl-workspace" label="the reflectometry workspace" />
        {!hosted && <Button type="button" onClick={onClose}>Back to plot</Button>}
      </header>
      {hasModel && open && <RunOptions run={run} estimate={estimate} />}
    </>
  );
}
