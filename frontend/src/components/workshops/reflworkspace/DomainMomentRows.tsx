// Model pane: the second magnetic domain as three plain numbers, not a table of layers. The domain is the first stack with
// its magnetisation scaled and turned as a whole (lib/reflWsDomain.ts): the share of the area it covers, one size factor
// for every magnetic layer, and one angle from the field. Each has its value, the free/fixed dot and editable bounds.

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { DOMAIN_MOMENT, MOMENT_RANGE } from "../../../lib/reflWsDomain";
import FitToggle from "./FitToggle";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import * as ops from "./reflWsMixtureOps";
import type { WsModel, WsParam } from "./reflWsTypes";

interface Row {
  id: "fraction" | "scale" | "angle";
  wire: string;
  label: string;
  hint: string;
  param: WsParam;
  range: readonly [number, number];
  patch: (patch: Partial<WsParam>) => (m: WsModel) => WsModel;
}

function rows(model: WsModel): Row[] {
  const mix = model.mixture;
  if (!mix) return [];
  const moment = mix.moment ?? DOMAIN_MOMENT;
  return [
    { id: "fraction", wire: "mix.fraction", label: "Share of the area", hint: "The share of the beam on the second domain (0 to 0.5 keeps it the smaller one).", param: mix.fraction, range: [0, 1], patch: (p) => (m) => ops.setFraction(m, p) },
    { id: "scale", wire: "mix.moment_scale", label: "Moment, relative to the first domain", hint: "From -1 to 1: the second domain's magnetic SLD is this times the first's, reversed when negative.", param: moment.scale, range: MOMENT_RANGE.scale, patch: (p) => (m) => ops.setMoment(m, "scale", p) },
    { id: "angle", wire: "mix.moment_angle", label: "Angle from the field (degrees)", hint: "From -90 to 90: 0 is along the guide field and 90 across it.", param: moment.angle, range: MOMENT_RANGE.angle, patch: (p) => (m) => ops.setMoment(m, "angle", p) },
  ];
}

export default function DomainMomentRows({ model, edit }: { model: WsModel; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const polarised = model.data.some((d) => d.channel.spin !== "none");
  return (
    <div className="qzk-wsmo" role="group" aria-label="Second domain">
      <div className="qzk-wsmo-row qzk-wsmo-head" aria-hidden="true">
        <span />
        <span>value</span>
        <span />
        <span>min</span>
        <span>max</span>
      </div>
      {rows(model).map((r) => {
        const noEffect = r.id !== "fraction" && !polarised;
        return (
          <div key={r.id} className="qzk-wsmo-row" data-tip={noEffect ? "Needs a polarised data set." : r.hint}>
            <label className="qzk-wsmo-lbl" htmlFor={`ws-${r.id}`}>{r.label}</label>
            <BufferedNumberField
              className="qzk-ws-num"
              id={`ws-${r.id}`}
              aria-label={r.wire}
              value={r.param.value}
              min={r.range[0]}
              max={r.range[1]}
              required
              width={PARAM_CELL_WIDTH}
              onValue={(v) => v !== undefined && edit(r.patch({ value: v }))}
            />
            <FitToggle label={r.wire} vary={r.param.vary} onToggle={() => edit(r.patch({ vary: !r.param.vary }))} />
            <BufferedNumberField
              className="qzk-ws-num"
              aria-label={`${r.wire} minimum`}
              placeholder="min"
              value={r.param.min ?? r.range[0]}
              width={PARAM_CELL_WIDTH}
              onValue={(v) => v !== undefined && edit(r.patch({ min: v }))}
            />
            <BufferedNumberField
              className="qzk-ws-num"
              aria-label={`${r.wire} maximum`}
              placeholder="max"
              value={r.param.max ?? r.range[1]}
              width={PARAM_CELL_WIDTH}
              onValue={(v) => v !== undefined && edit(r.patch({ max: v }))}
            />
          </div>
        );
      })}
    </div>
  );
}
