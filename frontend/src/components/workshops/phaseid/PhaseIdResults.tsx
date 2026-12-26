// Phase identification ▸ the answer: the phases the evidence supports and how far, what is
// left over, and every candidate's score with its lines.

import { useMemo, useState, type ReactNode } from "react";

import { candidateName, CONFIDENCE_LABEL, noPhaseText, orList, phaseTitle, plural, runSummary, type PhaseConfidence } from "../../../lib/phaseIdWording";
import type { XrdIdentifiedPhase, XrdMatchCandidate, XrdMatchResult } from "../../../lib/xrdMatch";
import { overlayGroups, stickLabel, togglePhaseSticks } from "../../../store/phaseId";
import { useApp } from "../../../store/useApp";
import { Badge, Button } from "../../primitives";
import type { PhaseIdAnswer } from "./usePhaseIdentify";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";

const TONE: Readonly<Record<PhaseConfidence, "ok" | "warn" | "neutral">> = {
  supported: "ok", tentative: "neutral", ambiguous: "warn", cannot_discriminate: "warn",
};
const SHOWN_FIRST = 6;
const signed = (v: number, digits: number): string => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(digits)}`;
const strength = (v: number | null): string => (v === null ? "—" : v >= 9.95 ? v.toFixed(0) : v.toFixed(1));

/** `children`: the Accept row, right under the phases it accepts. */
export default function PhaseIdResults({ answer, children }: { answer: PhaseIdAnswer; children?: ReactNode }) {
  const { result: r } = answer;
  return (
    <>
      {r.phases.length === 0
        ? <p className="qz-phid-note" data-testid="phase-id-none">{noPhaseText(r, answer.wider)}</p>
        : r.phases.map((p) => <PhaseCard key={p.step} p={p} result={r} />)}
      <LeftOver result={r} />
      {children}
      {r.ranked.length > 0 && <CandidateTable result={r} />}
      <p className="qzk-ds-meta qz-phid-note" data-testid="phase-id-summary">{runSummary(r)}</p>
    </>
  );
}

function PhaseCard({ p, result }: { p: XrdIdentifiedPhase; result: XrdMatchResult }) {
  return (
    <section className="qz-phid-phase" aria-label={`Phase ${p.step}: ${phaseTitle(p)}`}>
      <div className="qz-phid-head">
        <h4>{phaseTitle(p)}</h4>
        <Badge tone={TONE[p.confidence]}>{CONFIDENCE_LABEL[p.confidence]}</Badge>
      </div>
      <div className="qz-phid-facts">
        {p.n_matched} of {plural(p.n_peaks, p.step === 1 ? "peak" : "remaining peak")} · {p.n_strong_observed} of {plural(p.n_strong_lines, "strong line")} · FOM {p.fom.toFixed(2)}
        {result.shift_kind === "none" ? "" : ` · shift ${signed(p.shift, 3)}°`}
      </div>
      {(p.alternatives.length > 0 || p.duplicates.length > 0 || p.reasons.length > 0) && (
        <ul className="qz-phid-reasons">
          {p.alternatives.length > 0 && <li>Could also be {orList(p.alternatives)}: the same peaks fit within the tolerance.</li>}
          {p.duplicates.length > 0 && <li>Same structure as {p.duplicates.join(", ")}.</li>}
          {p.reasons.map((why) => <li key={why}>{why}</li>)}
        </ul>
      )}
      <LineDetails c={p} open={false} />
      <div className="qz-phid-actions"><StickButton c={p} wavelength={result.wavelength} /></div>
    </section>
  );
}

function LeftOver({ result: r }: { result: XrdMatchResult }) {
  return (
    <div>
      <div className="qz-phid-facts" data-testid="phase-id-unexplained">
        {r.unexplained.length === 0
          ? r.phases.length > 0 ? "Every peak is explained." : ""
          : `Unexplained: ${r.unexplained.map((u) => `${u.two_theta.toFixed(2)}°`).join(", ")}`}
      </div>
      {r.excluded.length > 0 && (
        <details>
          <summary className="qzk-field-lbl">{plural(r.excluded.length, "peak")} set aside</summary>
          <ul className="qz-phid-reasons" data-testid="phase-id-excluded">
            {r.excluded.map((e) => <li key={e.index}>{e.two_theta.toFixed(2)}°: {e.reason}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function StickButton({ c, wavelength, compact = false }: { c: XrdMatchCandidate; wavelength: number; compact?: boolean }) {
  const refLines = useApp((s) => s.refLines);
  const shown = useMemo(() => overlayGroups(refLines).has(stickLabel(c, wavelength)), [refLines, c, wavelength]);
  if (c.source === "pattern") return <span className="qzk-ds-meta">on plot</span>;
  return (
    <Button size="sm" aria-pressed={shown} aria-label={`Show the lines of ${phaseTitle(c)} on the graph`} disabled={c.lines.length === 0}
      onClick={() => togglePhaseSticks(c, wavelength)}>
      {compact ? "Lines" : shown ? "Lines shown on plot" : "Show lines on plot"}
    </Button>
  );
}

function CandidateTable({ result: r }: { result: XrdMatchResult }) {
  const [all, setAll] = useState(false);
  const rows = all ? r.ranked : r.ranked.slice(0, SHOWN_FIRST);
  return (
    <div className="qz-phid-lines">
      <table className="qz-data-table qz-phid-table" aria-label="candidate phases">
        <thead>
          <tr>
            <th>All candidates</th>
            <th title="Figure of merit, 0 to 1: peaks explained × strong lines seen × position and intensity agreement">FOM</th>
            <th title="Peaks matched, of all peaks searched">Peaks</th>
            <th title="Strong reference lines with a peak, of those expected in the scan">Strong</th>
            <th title="Peaks this phase alone leaves unexplained">Left</th>
            <th aria-label="On the graph" />
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => <CandidateRow key={`${c.source}:${c.name}:${i}`} c={c} wavelength={r.wavelength} />)}
        </tbody>
      </table>
      {r.ranked.length > SHOWN_FIRST && (
        <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${r.ranked.length}`}</Button>
      )}
    </div>
  );
}

function CandidateRow({ c, wavelength }: { c: XrdMatchCandidate; wavelength: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr>
        <td>
          <Button variant="bare" type="button" className="qz-phid-name" aria-expanded={open} title="Show its matched lines" onClick={() => setOpen((v) => !v)}>
            <span className="qz-phid-caret" aria-hidden="true">{open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}</span>
            {candidateName(c)}{c.orientation ? ` ${c.orientation}` : ""}
          </Button>
        </td>
        <td>{c.fom.toFixed(2)}</td>
        <td>{c.n_matched}/{c.n_peaks}</td>
        <td>{c.n_strong_observed}/{c.n_strong_lines}</td>
        <td>{c.n_peaks - c.n_matched}</td>
        <td><StickButton c={c} wavelength={wavelength} compact /></td>
      </tr>
      {open && <tr className="qz-phid-detail"><td colSpan={6}><LineTable c={c} /></td></tr>}
    </>
  );
}

function LineDetails({ c, open }: { c: XrdMatchCandidate; open: boolean }) {
  return (
    <details open={open}>
      <summary className="qzk-field-lbl">Matched lines</summary>
      <LineTable c={c} />
    </details>
  );
}

/** The basis of a candidate's lines, when it limits what the match can say. */
function basisNote(c: XrdMatchCandidate): string | null {
  if (c.wavelength_assumed) return "This pattern states no wavelength: the scan's is assumed.";
  if (c.absences === "lattice") return "Line positions only, and some listed lines may not exist (no atom positions).";
  return c.intensity_basis === "none" ? "Line positions only: no reference intensities, so every line counts as strong." : null;
}

function LineTable({ c }: { c: XrdMatchCandidate }) {
  const obsTop = Math.max(0, ...c.matches.map((m) => m.obs_intensity ?? 0));
  const note = basisNote(c);
  return (
    <div className="qz-phid-lines">
      <table className="qz-data-table qz-phid-table" aria-label={`matched lines of ${phaseTitle(c)}`}>
        <thead><tr><th>hkl</th><th>2θ (°)</th><th>Δ2θ (°)</th><th title="Observed intensity, strongest matched peak = 100">I obs</th><th title="Reference intensity, strongest line = 100">I ref</th></tr></thead>
        <tbody>
          {c.matches.map((m) => (
            <tr key={m.peak_index}>
              <td>{m.label || "—"}</td><td>{m.two_theta.toFixed(3)}</td><td>{signed(m.delta, 3)}</td>
              <td>{m.obs_intensity === null || obsTop <= 0 ? "—" : strength((100 * m.obs_intensity) / obsTop)}</td><td>{strength(m.ref_intensity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.missing_strong.length > 0 && (
        <p className="qzk-ds-meta qz-phid-note">Strong lines not seen: {c.missing_strong.map((m) => `${m.label || "line"} at ${m.two_theta.toFixed(2)}°`).join(", ")}</p>
      )}
      {note && <p className="qzk-ds-meta qz-phid-note">{note}</p>}
    </div>
  );
}
