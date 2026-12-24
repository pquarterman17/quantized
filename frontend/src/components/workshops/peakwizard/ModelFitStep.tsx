// Peak analyzer step ④ for the mixed-shape model engine (audit P2.4 slice 2):
// run / cancel `/api/peaks/model-fit` over the wizard's fitted x-range, show
// the backend's ASCII error detail verbatim, then the result and a preview.
// "Start from fit" copies the fitted values into the step-③ start values.

import { Button } from "../../primitives";
import { OutOfDateNote, WorkbenchMessage } from "../workbench/WorkbenchParts";
import FitProgress from "./FitProgress";
import { freeCount } from "./peakDefaults";
import ModelFitPreview from "./ModelFitPreview";
import ModelFitResults from "./ModelFitResults";
import { SetupProblems } from "./ModelSetupView";
import type { PeakWizardState } from "./usePeakWizard";
import { backgroundLabel } from "./peakModelParams";

const faint = { color: "var(--text-faint)" } as const;

export default function ModelFitStep({ w }: { w: PeakWizardState }) {
  const m = w.model;
  const r = m.result;
  const n = m.setup.shapes.length;
  const free = freeCount(m.setup.params);
  return (
    <>
      <div className="qzk-ds-meta" style={{ ...faint, marginBottom: 6 }}>
        {n} peak(s) · {backgroundLabel(m.setup.background)} · {free} free
        parameters (edit them in step 3){m.windowed ? " · fitted over ±3 FWHM around each peak" : ""}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <Button
          size="sm"
          variant="primary"
          disabled={m.busy || m.publishing || n === 0 || m.problems.length > 0}
          title={m.problems.length > 0
            ? "fix the parameter table (step 3) first"
            : m.publishing ? "publishing to the peak table — wait for it to finish" : undefined}
          onClick={() => void m.run()}
        >
          {m.busy ? "Fitting…" : r ? "Re-fit" : "Fit"}
        </Button>
        {m.busy && (
          <Button size="sm" onClick={m.cancel}>
            Cancel
          </Button>
        )}
        {r && !m.busy && (
          <Button size="sm" variant="ghost" title="use the fitted values as the next start" onClick={m.startFromResult}>
            Start from fit
          </Button>
        )}
        {r && !m.busy && (
          <Button
            size="sm"
            disabled={m.publishBlock !== null || m.publishing}
            title={m.publishBlock ?? "save these peaks, with their errors and shapes, as this dataset's peak table"}
            onClick={() => void m.publishToTable()}
          >
            Publish to peak table
          </Button>
        )}
      </div>
      <FitProgress w={w} free={free} />
      {r && !m.busy && m.publishBlock && !m.published && (
        <div className="qzk-ds-meta" style={{ ...faint, marginTop: 6 }}>
          Not publishable: {m.publishBlock}
        </div>
      )}
      {m.publishNote && (
        <div
          role="status"
          className="qzk-ds-meta"
          style={{ color: m.publishNote.ok ? "var(--ok)" : "var(--danger)", marginTop: 6 }}
        >
          {m.publishNote.text}
        </div>
      )}
      <SetupProblems problems={m.problems} />
      <WorkbenchMessage refusal={m.errorRefusal ? m.error : null} error={m.errorRefusal ? null : m.error} />
      {m.notice && (
        <div className="qzk-ds-meta" style={{ ...faint, marginTop: 6 }}>
          {m.notice}
        </div>
      )}
      {r && m.stale && (
        <OutOfDateNote block>
          the parameters changed since this fit — its curves are off the graph and it cannot be
          integrated or reported until you Re-fit.
        </OutOfDateNote>
      )}
      {r && (
        <>
          <ModelFitResults r={r} review={m.review} peaksFitted={m.peaksFitted} />
          <ModelFitPreview r={r} />
        </>
      )}
    </>
  );
}
