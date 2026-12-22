// Reflectometry workspace: the results pane. The one status chip (click: the
// messages, in flow), the fit's objective, then the fitted parameters per
// sample with their standard errors. A parameter set by an expression reads
// "derived" and has no error bar. Rows carry the badges the model pane shows
// by layer id (`resultBadges`). The actions on the fit sit under the table.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { ReflFitResult } from "../../../lib/api/reflectivity";
import { formatNum, objectiveSummary } from "../reflectivity/reflFitModel";
import { TONE_COLOUR } from "../reflectivity/reflFitStatus";
import HelpButton from "../../primitives/HelpButton";
import MultistartList from "./MultistartList";
import StatusChip from "./StatusChip";
import { BADGE_TEXT, resultGroups, type ResultsContext, type WsParamResult } from "./reflWsResults";
import { wsMessages, wsStatusChip } from "./reflWsStatus";
import "./reflWsPanes.css";

const NOT_DETERMINED = "The data do not determine this parameter (its error would exceed its allowed range): no error is shown, and the other errors were computed with it held at its fitted value.";

export interface ResultsActions {
  onApply?: () => void;
  onAddToReport?: () => void;
  onAddCurves?: () => void;
  onSendToFigure?: () => void;
  onOpenLogPlot?: () => void;
  onOverlay?: () => void;
  applyBlocked?: string | null;
  reporting?: boolean;
  curvesAdded?: boolean;
}

export default function ResultsPane({
  result,
  running,
  stale,
  error,
  blocked = null,
  context,
  actions = {},
  uncertainty,
  live = true,
  chipHost,
  startingChi2 = null,
}: {
  /** The fit on show: the live one, or a saved one (which keeps no curves). */
  result: Omit<ReflFitResult, "curves" | "sld_profiles"> | null;
  running: boolean;
  stale: boolean;
  error: string | null;
  /** Why the model cannot run now (compile problem). */
  blocked?: string | null;
  context: ResultsContext;
  actions?: ResultsActions;
  /** The DREAM estimate for the fit on show (ReflUncertainty), drawn under the actions. */
  uncertainty?: ReactNode;
  /** The buttons that act on the live fit; a saved fit has its own under the history picker. */
  live?: boolean;
  /** Where the status chip is drawn: undefined, here; an element, there (the workspace header); null, nowhere yet. */
  chipHost?: HTMLElement | null;
  /** While no fit is on show: the reduced chi-squared of the model's current values (the starting model's, 1/dR weighting only). */
  startingChi2?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const input = { running, result, stale, error, blocked, names: context };
  const chip = wsStatusChip(input);
  const messages = wsMessages(input);
  const params = result?.parameters as WsParamResult[] | undefined;
  const groups = useMemo(() => (params ? resultGroups(params, { ...context, stale }) : []), [params, context, stale]);
  const obj = result ? objectiveSummary(result) : null;
  // The chip may sit far from the list it opens (in the header): bring the list into view when it opens.
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);
  const chipEl = <StatusChip chip={chip} open={open} count={messages.length} onToggle={() => setOpen((o) => !o)} />;
  const sendTo = [
    { label: "Report", on: actions.onAddToReport, off: stale || actions.reporting, tip: undefined },
    { label: actions.curvesAdded ? "Curves (added)" : "Curves", on: actions.onAddCurves, off: stale, tip: "Add the fit curves to the library as worksheets." },
    { label: "Figure page", on: actions.onSendToFigure, off: stale, tip: undefined },
    { label: "Plot (log Y)", on: actions.onOpenLogPlot, off: stale, tip: undefined },
    { label: "Overlay on data", on: actions.onOverlay, off: stale, tip: "Draw the fitted curve over the data on its plot." },
  ];
  return (
    <div className="qzk-wsp qzk-wsp-flow" aria-label="fit results" data-testid="ws-results">
      {chipHost === undefined ? (
        <div className="qzk-wsr-bar">{chipEl}</div>
      ) : (
        chipHost && createPortal(chipEl, chipHost)
      )}
      {/* The last fit, in one line: the verdict, then what is behind it and where it can go. */}
      <div className="qzk-wsr-line" role="group" aria-label="last fit">
        {chipHost !== undefined && (
          <span className="qzk-wsr-verdict" data-testid="ws-verdict" data-state={chip.state}>
            {chip.label}
          </span>
        )}
        <button type="button" className="qz-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Details
        </button>
        {result && live && (
          <>
            <button type="button" className="qz-btn" aria-expanded={sendOpen} onClick={() => setSendOpen((o) => !o)}>
              Send to
            </button>
            <button type="button" className="qz-btn" disabled={!actions.onApply || stale || !!actions.applyBlocked} title={actions.applyBlocked ?? "Write the fitted values into the model."} onClick={actions.onApply}>
              Apply to model
            </button>
          </>
        )}
      </div>
      {result && live && sendOpen && (
        <div className="qzk-wsr-actions" role="group" aria-label="send the fit to">
          {sendTo.map((t) => (
            <button key={t.label} type="button" className="qz-btn" disabled={!t.on || t.off} title={t.tip} onClick={t.on}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      {open && (
        <ul ref={listRef} className="qzk-wsr-msgs" aria-label="fit messages" data-testid="ws-messages">
          {messages.length === 0 && <li style={{ color: "var(--text-faint)" }}>Nothing to report yet.</li>}
          {messages.map((m, i) => (
            <li key={i} style={{ color: TONE_COLOUR[m.tone] }} title={m.full}>
              {m.text}
              {m.topic && <HelpButton topic={m.topic} label="this message" />}
            </li>
          ))}
        </ul>
      )}
      {!result && startingChi2 !== null && Number.isFinite(startingChi2) && (
        <div className="qzk-wsr-start" data-testid="ws-start-chi" title="The model as it stands against the data, not a fit result">
          Starting model: reduced chi-squared {formatNum(startingChi2)}
        </div>
      )}
      {result && obj && (
        <div className="qzk-wsr-grid">
          <span>{obj.label}</span>
          <span className="qzk-wsr-num" data-testid="ws-objective">{formatNum(obj.value)}</span>
          <span>points / free</span>
          <span className="qzk-wsr-num">
            {result.n_points} / {result.n_free}
          </span>
          <span>evaluations</span>
          <span className="qzk-wsr-num">{result.n_evaluations}</span>
          {context.repeatCounts && (
            <>
              <span>repeats</span>
              <span className="qzk-wsr-num" title={context.repeatsText} data-testid="ws-repeats">
                {context.repeatCounts}
              </span>
            </>
          )}
        </div>
      )}
      {open && result?.multistart && <MultistartList multistart={result.multistart} weighted={result.weighting === "dr"} />}
      {open && groups.map((g) => (
        <div key={g.id} role="table" aria-label={`parameters ${g.label}`}>
          {(groups.length > 1 || g.id !== "S1") && <div className="qzk-wsr-group">{g.label}</div>}
          {g.rows.map((r) => (
            <div key={r.name} role="row" className="qzk-wsr-row" data-testid="ws-param-row">
              <span role="rowheader" style={{ color: "var(--text-dim)", overflowWrap: "anywhere" }} title={r.name}>
                {r.label}
              </span>
              <span role="cell" className="qzk-wsr-num">
                {r.valueText}
              </span>
              <span role="cell" className="qzk-wsr-num" title={r.expr ? `= ${r.expr}` : undefined} data-testid="ws-param-err">
                {r.errorText}
              </span>
              <span role="cell" style={{ color: "var(--text-faint)" }}>
                {r.unit}
              </span>
              <span role="cell" className="qzk-wsr-flag" title={r.flags.includes("undetermined") ? NOT_DETERMINED : r.flags.includes("bound") ? "Ended on a bound: widen it or fix the parameter." : undefined}>
                {[r.tie ? `= ${r.tie}` : "", ...r.flags.filter((f) => f !== "derived").map((f) => BADGE_TEXT[f])].filter(Boolean).join(", ")}
              </span>
            </div>
          ))}
        </div>
      ))}
      {!result && !running && <div className="qzk-wsp-empty">No fit yet.</div>}
      {open && uncertainty}
    </div>
  );
}
