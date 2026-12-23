// The Sample tab's table: one table for the model and the fit result (air on top, substrate at the bottom). With two or more data
// sets, "Show values for" picks which data set's numbers it shows; the mark after each number says how the value is shared (the
// value menu) and the fit's error stands under it. Reads and writes the model through the workspace store.

import { useMemo, useState } from "react";

import HelpButton from "../../primitives/HelpButton";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsView } from "../../../store/reflWsView";
import { useApp } from "../../../store/useApp";
import ConstraintsEditor, { type ValidateExpr } from "./ConstraintsEditor";
import LayerTable from "./LayerTable";
import type { RowEdits } from "./LayerRow";
import { apply, clearOverride, renameLayer, setGraded, setKnotSetting, setKnotValue } from "./modelPaneEdits";
import { tiedCells } from "./layerLook";
import { isPolarized, toFriendly, type RowBadges } from "./modelPaneView";
import { repeatEditsFor } from "./repeatEdits";
import { fitCells, setInfos } from "./reflWsCells";
import { dragTarget } from "./reflWsDrag";
import { applySharing, cellOf, isGroupTie, undeclareDead, readSharing, setSharedLimits, setSharedValue, valueOf } from "./reflWsSharing";
import type { RowSharing } from "./rowSharing";
import ShowValuesFor from "./ShowValuesFor";
import { useReflWsLive } from "./useReflWsLive";
import type { LayerField, SampleId, WsModel } from "./reflWsTypes";
import type { WsParamResult } from "./reflWsResults";
import type { SldPreset } from "../../../lib/types";
import "./reflModelPane.css";

const NO_BADGES: RowBadges = {};
const NO_BOUNDS: readonly { name: string; min: number | null; max: number | null }[] = [];

export default function ModelPane({
  badges = NO_BADGES,
  validate,
  presets,
  onSlabs,
  fitStale = false,
}: {
  /** The fit on show is out of date: its errors and marks belong to values that are not the table's any more, so none is shown. */
  fitStale?: boolean;
  /** Row badges by layer id (R-hat poor, at a bound, not determined, derived, stale). */
  badges?: RowBadges;
  /** Checks a constraint's expression; null = fine, else the reason. */
  validate?: ValidateExpr;
  /** The materials of the superlattice form; without them the menu offers a plain layer only. */
  presets?: SldPreset[];
  /** A refl1d slabs file was read as the layer model (the add menu). */
  onSlabs?: (loaded: WsModel) => void;
}) {
  const model = useReflWorkspace((s) => s.model);
  const selectedLayerId = useReflWorkspace((s) => s.selectedLayerId);
  const selectedSample = useReflWorkspace((s) => s.selectedSample);
  const datasets = useApp((s) => s.datasets);
  const unit = useReflWsView((s) => s.magUnit);
  const errors = useReflWsView((s) => s.errors);
  const live = useReflWsLive((s) => s.result);
  const sent = useReflWsLive((s) => s.record?.request.parameters) ?? NO_BOUNDS;
  const [menu, setMenu] = useState<{ layerId: string; field: LayerField } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const store = useReflWorkspace.getState;
  const fits = useMemo(() => fitCells(fitStale ? undefined : (live?.parameters as WsParamResult[] | undefined), errors, sent), [live, errors, fitStale, sent]);
  const names = useMemo(() => new Map(datasets.map((d) => [d.id, d.name])), [datasets]);
  const sets = useMemo(() => (model ? setInfos(model, names) : []), [model, names]);
  if (!model) return null;
  const polarized = isPolarized(model);
  const shown: SampleId = sets.some((s) => s.id === selectedSample) ? selectedSample : "S1";

  const sharing: RowSharing = {
    shown,
    sets,
    unit,
    fits,
    menu,
    message,
    read: (layerId, field) => readSharing(model, layerId, field),
    param: (layerId, field) => valueOf(model, layerId, field, shown),
    cell: (layerId, field) => cellOf(model, layerId, field, shown),
    value: (layerId, field, value) => apply((m) => setSharedValue(m, layerId, field, shown, { value })),
    lock: (layerId, field) => {
      const t = dragTarget(model, layerId, field, shown);
      return t.ok ? null : t.why;
    },
    choose: (layerId, field, choice) => {
      const r = applySharing(model, layerId, field, choice);
      if ("refused" in r) {
        setMessage(r.refused);
        return r.refused;
      }
      setMessage(null);
      apply(() => r);
      return null;
    },
    unset: (layerId, field) => apply((m) => (field === "dead_above" || field === "dead_below" ? undeclareDead(m, layerId, field) : m)),
    limits: (layerId, field, p) => apply((m) => setSharedLimits(m, layerId, field, p)),
    toggleMenu: (layerId, field) => {
      setMessage(null);
      setMenu((cur) => (cur && cur.layerId === layerId && cur.field === field ? null : { layerId, field }));
    },
  };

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
        <h2>Sample</h2>
        <HelpButton topic="refl-model" label="the model" />
      </header>
      <ShowValuesFor sets={sets} shown={shown} onPick={(id) => store().selectSample(id)} />
      <LayerTable
        model={model}
        polarized={polarized}
        selectedLayerId={selectedLayerId}
        badges={badges}
        edits={edits}
        repeat={repeatEditsFor("A")}
        presets={presets}
        sharing={sharing}
        slabs={presets && onSlabs ? { radiation: model.radiation, presets, onLoad: onSlabs } : undefined}
        tied={tiedCells(model.constraints.filter((c) => !isGroupTie(c)), model.layers, (t) => toFriendly(t, model))}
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
