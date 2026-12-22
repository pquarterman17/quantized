// The reflectometry workspace's model pane (left): samples bar, the drawn stack,
// the layer table and the constraints. Reads and writes the model through the
// workspace store; badges and the expression validator come in as props, so
// nothing here knows how a fit ran or how a model compiles.

import HelpButton from "../../primitives/HelpButton";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import ConstraintsEditor, { type ValidateExpr } from "./ConstraintsEditor";
import LayerTable from "./LayerTable";
import type { RowEdits } from "./LayerRow";
import SamplesBar from "./SamplesBar";
import { clearOverride, renameLayer, renameSample, setGraded, setKnotSetting, setKnotValue } from "./modelPaneEdits";
import { tiedCells } from "./layerLook";
import { showsAngle } from "./reflWsAngle";
import { isPolarized, toFriendly, type RowBadges } from "./modelPaneView";
import { repeatEditsFor } from "./repeatEdits";
import type { SldPreset } from "../../../lib/types";
import "./reflModelPane.css";

const NO_BADGES: RowBadges = {};

export default function ModelPane({
  badges = NO_BADGES,
  validate,
  presets,
}: {
  /** Row badges by layer id (R-hat poor, at a bound, not determined, derived, stale). */
  badges?: RowBadges;
  /** Checks a constraint's expression; null = fine, else the reason. */
  validate?: ValidateExpr;
  /** The materials of the superlattice form; without them the menu offers a plain layer only. */
  presets?: SldPreset[];
}) {
  const model = useReflWorkspace((s) => s.model);
  const selectedLayerId = useReflWorkspace((s) => s.selectedLayerId);
  const selectedSample = useReflWorkspace((s) => s.selectedSample);
  const store = useReflWorkspace.getState;
  if (!model) return null;
  const polarized = isPolarized(model);

  const edits: RowEdits = {
    select: (id) => store().selectLayer(id),
    rename: renameLayer,
    value: (id, field, value, sample) => store().updateLayerParam(id, field, { value }, sample),
    vary: (id, field, vary, sample) => store().updateLayerParam(id, field, { vary }, sample),
    clear: (id, field, sample) => clearOverride(id, sample, field),
    move: (id, to) => store().moveLayer(id, to),
    add: (afterId) => store().addLayer(afterId),
    remove: (id) => store().removeLayer(id),
    graded: setGraded,
    knots: { value: setKnotValue, setting: setKnotSetting },
  };

  return (
    <section className="qzk-ws-model" aria-label="Model">
      <header className="qzk-ws-head">
        <h2>Model</h2>
        <HelpButton topic="refl-model" label="the model" />
        {showsAngle(model) && <HelpButton topic="refl-angle" label="the magnetisation angle" />}
      </header>
      <SamplesBar
        samples={model.samples}
        selected={selectedSample}
        onSelect={(id) => store().selectSample(id)}
        onAdd={() => store().addSample()}
        onRemove={(id) => store().removeSample(id)}
        onRename={renameSample}
      />
      <LayerTable
        model={model}
        polarized={polarized}
        selectedLayerId={selectedLayerId}
        badges={badges}
        edits={edits}
        repeat={repeatEditsFor("A")}
        presets={presets}
        tied={tiedCells(model.constraints, model.layers, (t) => toFriendly(t, model))}
        onBounds={(id, field, sample, bound, v) => store().updateLayerParam(id, field, { [bound]: v }, sample)}
      />
      <ConstraintsEditor
        model={model}
        polarized={polarized}
        validate={validate}
        onSet={(c) => store().setConstraint(c)}
        onRemove={(id) => store().removeConstraint(id)}
      />
    </section>
  );
}
