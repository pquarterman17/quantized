// Model pane: the second magnetic domain as three plain numbers, not a table of layers. The domain is the first stack with
// its magnetisation scaled and turned as a whole (lib/reflWsDomain.ts): the share of the area it covers, one size factor
// for every magnetic layer, and one angle from the field. Each has its value and the value menu (fixed or fitted, and its limits).

import { useMemo, useState } from "react";

import { applyMixSharing, mixValueOf, readMixSharing, setMixLimits, setMixValue } from "../../../lib/reflWsMixSets";
import { dataSetIds } from "../../../lib/reflWsFamily";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { setInfos } from "./reflWsCells";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { DOMAIN_MOMENT, MOMENT_RANGE } from "../../../lib/reflWsDomain";
import ValueMenu, { ValueMark } from "./ValueMenu";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import * as ops from "./reflWsMixtureOps";
import type { MixField, WsModel, WsParam } from "./reflWsTypes";

interface Row {
  id: "fraction" | "scale" | "angle";
  field: MixField;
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
    { id: "fraction", field: "fraction", wire: "mix.fraction", label: "Share of the area", hint: "The share of the beam on the second domain (0 to 0.5 keeps it the smaller one).", param: mix.fraction, range: [0, 1], patch: (p) => (m) => ops.setFraction(m, p) },
    { id: "scale", field: "moment_scale", wire: "mix.moment_scale", label: "Moment, relative to the first domain", hint: "From -1 to 1: the second domain's magnetic SLD is this times the first's, reversed when negative.", param: moment.scale, range: MOMENT_RANGE.scale, patch: (p) => (m) => ops.setMoment(m, "scale", p) },
    { id: "angle", field: "moment_angle", wire: "mix.moment_angle", label: "Angle from the field (degrees)", hint: "From -90 to 90: 0 is along the guide field and 90 across it.", param: moment.angle, range: MOMENT_RANGE.angle, patch: (p) => (m) => ops.setMoment(m, "angle", p) },
  ];
}

export default function DomainMomentRows({ model, edit }: { model: WsModel; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const polarised = model.data.some((d) => d.channel.spin !== "none");
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const datasets = useApp((s) => s.datasets);
  const names = useMemo(() => new Map(datasets.map((d) => [d.id, d.name])), [datasets]);
  const several = dataSetIds(model).length > 1;
  const sets = useMemo(() => setInfos(model, names), [model, names]);
  const selected = useReflWorkspace((s) => s.selectedSample);
  const shown = dataSetIds(model).includes(selected) ? selected : "S1";
  return (
    <div className="qzk-wsmo" role="group" aria-label="Second domain">
      {rows(model).map((r) => {
        const noEffect = r.id !== "fraction" && !polarised;
        return (
          <div key={r.id} className="qzk-wsmo-item">
            <div className="qzk-wsmo-row" data-tip={noEffect ? "Needs a polarised data set." : r.hint}>
              <label className="qzk-wsmo-lbl" htmlFor={`ws-${r.id}`}>{r.label}</label>
              <BufferedNumberField
                className="qzk-ws-num"
                id={`ws-${r.id}`}
                aria-label={r.label}
                value={several ? mixValueOf(model, r.field, shown).value : r.param.value}
                min={r.range[0]}
                max={r.range[1]}
                required
                width={PARAM_CELL_WIDTH}
                onValue={(v) => v !== undefined && edit(several ? (m) => setMixValue(m, r.field, shown, { value: v }) : r.patch({ value: v }))}
              />
              <ValueMark label={r.label} state={several ? readMixSharing(model, r.field).state : r.param.vary ? "shared" : "fixed"} open={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)} />
            </div>
            {open === r.id && several && (
              <ValueMenu
                label={r.label}
                sharing={readMixSharing(model, r.field)}
                sets={sets}
                limits={{ min: mixValueOf(model, r.field, shown).min ?? r.range[0], max: mixValueOf(model, r.field, shown).max ?? r.range[1], show: (v) => v, store: (v) => v }}
                message={message}
                onChoose={(c) => {
                  const out = applyMixSharing(model, r.field, c);
                  if ("refused" in out) setMessage(out.refused);
                  else {
                    setMessage(null);
                    edit(() => out);
                  }
                }}
                onLimits={(l) => edit((m) => setMixLimits(m, r.field, l))}
              />
            )}
            {open === r.id && !several && (
              <ValueMenu
                label={r.label}
                sharing={null}
                sets={[]}
                free={r.param.vary}
                limits={{ min: r.param.min ?? r.range[0], max: r.param.max ?? r.range[1], show: (v) => v, store: (v) => v }}
                message={null}
                onChoose={(c) => edit(r.patch({ vary: c.state !== "fixed" }))}
                onLimits={(p) => edit(r.patch(p as Partial<WsParam>))}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
