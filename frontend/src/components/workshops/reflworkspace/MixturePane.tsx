// Model pane: the optional "mixture of two stacks (areas that do not interfere)". Off by default. The
// measured curve is then the sum of two curves weighted by the share of the beam footprint each stack
// covers (a film that leaves some substrate bare, magnetic domains). The second stack is edited here
// with the same layer table as the first; its share is `mix.fraction`. Turning it off keeps the second
// stack (the caller's stash) for when it is turned on again.

import { useState } from "react";

import { Checkbox } from "../../primitives/Checkbox";
import { Select } from "../../primitives";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import HelpButton from "../../primitives/HelpButton";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import FitToggle from "./FitToggle";
import LayerCheckPanel from "./LayerCheckPanel";
import { applyFitted } from "./reflWsModelOps";
import LayerTable from "./LayerTable";
import { repeatEditsFor } from "./repeatEdits";
import type { RowEdits } from "./LayerRow";
import SlabsImport from "./SlabsImport";
import type { SldPreset } from "../../../lib/types";
import { tiedCells } from "./layerLook";
import { isPolarized, toFriendly } from "./modelPaneView";
import DomainProfile from "./DomainProfile";
import { isDomainMix } from "../../../lib/reflWsDomain";
import type { MixtureStart } from "./reflWsMixtureOps";
import type { WsModel } from "./reflWsTypes";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import * as ops from "./reflWsMixtureOps";

const START_OPTIONS = [
  { value: "bare", label: "bare substrate" },
  { value: "copy", label: "a copy of the first stack" },
  { value: "domain", label: "a magnetic domain" },
];

export default function MixturePane({
  model,
  presets,
  hasStash,
  edit,
  onToggle,
}: {
  model: WsModel;
  presets: SldPreset[];
  /** A second stack was entered and set aside when the mixture was turned off. */
  hasStash: boolean;
  edit: (fn: (m: WsModel) => WsModel) => void;
  onToggle: (on: boolean, how: MixtureStart) => void;
}) {
  const [start, setStart] = useState<MixtureStart>("domain");
  const selectedLayerId = useReflWorkspace((s) => s.selectedLayerId);
  const mix = model.mixture;
  const domain = isDomainMix(mix);
  const view: WsModel | null = mix ? { ...model, layers: mix.layers, samples: [model.samples[0]], constraints: model.constraints, repeats: mix.repeats } : null;
  const edits: RowEdits = {
    select: (id) => useReflWorkspace.getState().selectLayer(id),
    rename: (id, name) => edit((m) => ops.renameSecond(m, id, name)),
    value: (id, field, value) => edit((m) => ops.patchSecond(m, id, field, { value })),
    vary: (id, field, vary) => edit((m) => ops.patchSecond(m, id, field, { vary })),
    clear: () => undefined,
    move: (id, to) => edit((m) => ops.moveSecondLayer(m, id, to)),
    add: (afterId) => edit((m) => ops.addSecondLayer(m, afterId)?.model ?? m),
    remove: (id) => edit((m) => ops.removeSecondLayer(m, id)),
    graded: () => undefined,
  };
  return (
    <section className="qzk-ws-model" aria-label="Mixture of two stacks">
      <div className="qzk-ws-head">
        <Checkbox
          checked={mix !== undefined}
          onChange={(on) => onToggle(on, start)}
          title="The two stacks cover different parts of the beam footprint and do not interfere: their reflectivities add, weighted by the share of the area each covers."
        >
          Second domain
        </Checkbox>
        {!mix && !hasStash && <Select aria-label="Second stack starts as" title="Second stack starts as" options={START_OPTIONS} value={start} onChange={(e) => setStart(e.target.value as MixtureStart)} />}
        {domain ? <HelpButton topic="Magnetic domains" label="the magnetic domain" /> : <HelpButton topic="refl-mixture" label="the mixture of two stacks" />}
      </div>
      {!mix && hasStash && <div className="qzk-wsd-note">Second stack kept for later.</div>}
      {mix && view && (
        <>
          {mix.note && <div className="qzk-wsd-note" role="note">{mix.note}</div>}
          {!domain && (
            <SlabsImport
              label="Load second stack from refl1d slabs"
              radiation={model.radiation}
              presets={presets}
              onLoad={(loaded) => edit((m) => ops.loadSecond(m, loaded.layers))}
            />
          )}
          {domain && <DomainProfile model={model} edit={edit} />}
          <LayerCheckPanel part={{ kind: "domain" }} layerId={null} button="Do I need the second domain?" removeWord="Turn it off" onRemove={(r) => { onToggle(false, start); const m = useReflWorkspace.getState().model; if (m) useReflWorkspace.setState({ model: applyFitted(m, Object.fromEntries(r.fits.without.parameters.map((q) => [q.name, q.value]))) }); }} />
          {!domain && <LayerTable
            model={view}
            polarized={isPolarized(model)}
            selectedLayerId={selectedLayerId}
            badges={{}}
            edits={edits}
            allowGraded={false}
            tied={tiedCells(model.constraints, mix.layers, (t) => toFriendly(t, model), "B")}
            label="Second stack layers"
            repeat={repeatEditsFor("B")}
            presets={presets}
            onBounds={(id, field, _s, bound, v) => edit((m) => ops.patchSecond(m, id, field, { [bound]: v }))}
          />}
          {!domain && <div className="qzk-wsm" aria-label="Share of the second stack">
            <label className="qzk-field-lbl" htmlFor="ws-mix-fraction">Share of the beam on the second stack</label>
            <BufferedNumberField
              className="qzk-ws-num"
              id="ws-mix-fraction"
              aria-label="Share of the beam on the second stack"
              value={mix.fraction.value}
              min={0}
              max={1}
              required
              width={PARAM_CELL_WIDTH}
              onValue={(v) => v !== undefined && edit((m) => ops.setFraction(m, { value: v }))}
            />
            <FitToggle label="Share of the beam on the second stack" vary={mix.fraction.vary} onToggle={() => edit((m) => ops.setFraction(m, { vary: !mix.fraction.vary }))} />
          </div>}
        </>
      )}
    </section>
  );
}
