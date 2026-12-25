// Phase identification (XRD search/match) ▸ view. Peaks + candidate phases + one action;
// the answer names the phases the evidence supports, how far, and what is left over.
// State: usePhaseIdentify. Method and limits: calc/phase_match.py.

import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import { OutOfDateNote, WorkbenchMessage } from "../workbench/WorkbenchParts";
import { Button } from "../../primitives";
import { CandidateInputs, MatchInputs, PeakSourceInputs } from "./PhaseIdInputs";
import PhaseIdResults from "./PhaseIdResults";
import { usePhaseIdentify } from "./usePhaseIdentify";
import "./phaseId.css";

const BUSY = { finding: "Finding peaks…", matching: "Identifying…", saving: "Identify phases" } as const;

export default function PhaseIdentifySection() {
  const p = usePhaseIdentify();
  const { answer } = p;
  const reveal = useRevealAfterRun(answer?.result ?? null, p.busy === "finding" || p.busy === "matching");
  const phases = answer?.result.phases ?? [];
  const canAccept = !!answer && !p.stale && phases.length > 0;
  return (
    <div className="qz-phid" data-testid="phase-identify">
      <PeakSourceInputs p={p} />
      <CandidateInputs p={p} />
      <MatchInputs p={p} />
      <div className="qz-phid-actions">
        {/* Not `loading`: it hides the label, which names the running stage. */}
        <Button variant={canAccept && !answer.savedId ? "default" : "primary"} disabled={!!p.problem || p.busy !== null} disabledReason={p.problem} aria-busy={p.busy === "finding" || p.busy === "matching"}
          onClick={() => { reveal.arm(); void p.identify(); }}>
          {p.busy ? BUSY[p.busy] : "Identify phases"}
        </Button>
      </div>
      <WorkbenchMessage refusal={p.problem} error={p.error} />
      {p.stale && <OutOfDateNote block>the peaks, candidates or settings changed. Identify again.</OutOfDateNote>}
      {answer && !p.stale && (
        <div className="qz-phid-results" ref={reveal.ref} role="region" aria-label="Identified phases">
          <PhaseIdResults answer={answer}>
            {canAccept && (
              <div className="qz-phid-actions">
                <Button variant="primary" disabledReason={answer.savedId ? "Already saved in the Library." : p.busy !== null && "Wait for the running step to finish."} aria-busy={p.busy === "saving"} onClick={() => void p.accept()}>
                  {answer.savedId ? "Accepted" : p.busy === "saving" ? "Saving…" : "Accept"}
                </Button>
                <span className="qzk-ds-meta">{answer.savedId ? "Saved in the Library; the peaks are labeled." : "Labels the peaks and saves the result in the Library."}</span>
              </div>
            )}
          </PhaseIdResults>
        </div>
      )}
    </div>
  );
}
