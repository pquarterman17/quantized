import { Button, Select } from "../../primitives";
import { fmtNum } from "../../../lib/format";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { DEMAG_SHAPES, useDemagCorrection, type DemagShape } from "./useDemagCorrection";
import Icon from "../../primitives/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const SHAPE_OPTIONS = [
  { value: "", label: "Choose geometry…" },
  ...DEMAG_SHAPES.map((shape) => ({ value: shape, label: shape })),
];

export default function DemagCorrectionPane() {
  const d = useDemagCorrection();
  return (
    <div style={{ marginTop: 12 }}>
      <ReopenBanner tool="mag-demag" />
      {d.seedProblem && <div className="qzk-helptext" role="alert" style={{ color: "var(--warn)" }}>{d.seedProblem}</div>}
      <label className="qzk-field-lbl" htmlFor="mag-demag-shape">
        Sample geometry and field direction
      </label>
      <Select
        id="mag-demag-shape"
        options={SHAPE_OPTIONS}
        value={d.shape}
        onChange={(event) => d.setShape(event.target.value as DemagShape | "")}
      />
      <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--text-faint)" }}>
        Creates a new dataset using H<sub>internal</sub> = H<sub>applied</sub> − NM; magnetization must already be normalized by sample volume.
      </div>
      <div style={{ marginTop: 12 }}>
        <Button
          variant="primary"
          size="sm"
          disabled={d.busy || d.problem !== null} disabledReason={d.problem ?? (d.busy && "Still working; wait for it to finish.")}
          onClick={() => void d.apply()}
        >
          {d.busy ? "Correcting…" : <span>Create internal-field dataset <Icon d={ARROW_RIGHT} /></span>}
        </Button>
      </div>
      {d.problem && (
        <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, #c90)" }}>
          {d.problem}
        </div>
      )}
      {d.stale && (
        <OutOfDateNote block>the geometry, plot or data changed after the last correction. Create it again.</OutOfDateNote>
      )}
      {d.nFactor != null && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--text-faint)" }}>
          Applied N = {fmtNum(d.nFactor)} (4πN = {fmtNum(d.nCgs ?? Number.NaN)}).
        </div>
      )}
      {d.warning && (
        <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--warn, #c90)" }}>
          {d.warning}
        </div>
      )}
      {d.error && (
        <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--danger)" }}>
          {d.error}
        </div>
      )}
    </div>
  );
}
