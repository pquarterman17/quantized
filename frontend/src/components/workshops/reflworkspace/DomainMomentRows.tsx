// Model pane: the second magnetic domain as three plain numbers, not a table of layers. The domain is the first stack with
// its magnetisation scaled and turned as a whole (lib/reflWsDomain.ts): the share of the area it covers, one size factor
// for every magnetic layer, and one angle from the field. Each has the box that says whether the fit moves it and its number; a ticked one has a line under it: limits, a slider, and how it is shared between data sets (only with two or more on).

import { useMemo, useState } from "react";

import { mixFamily, mixValueOf, readMixSharing, setMixFree, setMixLimits, setMixValue } from "../../../lib/reflWsMixSets";
import { chooseStructure, type Choice } from "../../../lib/reflWsFamily";
import { dataSetIds } from "../../../lib/reflWsFamily";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useApp } from "../../../store/useApp";
import { setInfos } from "./reflWsCells";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { DOMAIN_MOMENT, MOMENT_RANGE } from "../../../lib/reflWsDomain";
import { FitBox } from "./FitToggle";
import { GroupLetters, SharingSelect } from "./SharingPick";
import SliderLine from "./SliderLine";
import { slide, slideDown } from "./reflWsSlide";
import { checkLimits, OUTSIDE_RULE } from "./reflWsLimits";
import { PARAM_CELL_WIDTH } from "./modelPaneView";
import * as ops from "./reflWsMixtureOps";
import type { MixField, WsModel, WsParam } from "./reflWsTypes";

interface Row {
  id: "fraction" | "scale" | "angle";
  field: MixField;
  wire: string;
  label: string;
  /** The line's short name. */
  short: string;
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
    { id: "fraction", field: "fraction", wire: "mix.fraction", label: "Share of the area", short: "Share", hint: "The share of the beam on the second domain (0 to 0.5 keeps it the smaller one).", param: mix.fraction, range: [0, 1], patch: (p) => (m) => ops.setFraction(m, p) },
    { id: "scale", field: "moment_scale", wire: "mix.moment_scale", label: "Moment, relative to the first domain", short: "Moment", hint: "From -1 to 1: the second domain's magnetic SLD is this times the first's, reversed when negative.", param: moment.scale, range: MOMENT_RANGE.scale, patch: (p) => (m) => ops.setMoment(m, "scale", p) },
    { id: "angle", field: "moment_angle", wire: "mix.moment_angle", label: "Angle from the field (degrees)", short: "Angle", hint: "From -90 to 90: 0 is along the guide field and 90 across it.", param: moment.angle, range: MOMENT_RANGE.angle, patch: (p) => (m) => ops.setMoment(m, "angle", p) },
  ];
}

export default function DomainMomentRows({ model, edit }: { model: WsModel; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const polarised = model.data.some((d) => d.channel.spin !== "none");
  const [message, setMessage] = useState<string | null>(null);
  const datasets = useApp((s) => s.datasets);
  const names = useMemo(() => new Map(datasets.map((d) => [d.id, d.name])), [datasets]);
  const several = dataSetIds(model).length > 1;
  const sets = useMemo(() => setInfos(model, names), [model, names]);
  const onSets = sets.filter((x) => model.data.some((d) => d.sample === x.id && !d.off));
  const selected = useReflWorkspace((s) => s.selectedSample);
  const shown = dataSetIds(model).includes(selected) ? selected : "S1";
  return (
    <div className="qzk-wsmo" role="group" aria-label="Second domain">
      {rows(model).filter((r) => r.id === "fraction" || !model.mixture?.own).map((r) => {
        const noEffect = r.id !== "fraction" && !polarised;
        const p = several ? mixValueOf(model, r.field, shown) : r.param;
        const info = several ? readMixSharing(model, r.field) : null;
        const fitted = info ? info.free : r.param.vary;
        const lo = p.min ?? r.range[0];
        const hi = p.max ?? r.range[1];
        const out = (p.min !== null || p.max !== null) && (p.value < lo || p.value > hi);
        const share = (c: Exclude<Choice, { state: "fixed" }>): void => {
          const out2 = chooseStructure(model, mixFamily(r.field), c);
          if ("refused" in out2) setMessage(out2.refused);
          else {
            setMessage(null);
            edit(() => out2);
          }
        };
        return (
          <div key={r.id} className="qzk-wsmo-item" data-tip={r.label} data-tip-desc={noEffect ? "Needs a polarised data set." : r.hint}>
            <SliderLine
              open={fitted}
              label={r.short}
              name={r.label}
              lead={
                <>
                  <FitBox label={r.label} checked={fitted} mixed={!!info && info.free && !info.allFree} onToggle={() => edit(several ? (m) => setMixFree(m, r.field, !fitted) : r.patch({ vary: !fitted }))} />
                  <span className="qzk-wsmo-lbl">{r.short}</span>
                  <BufferedNumberField
                    className="qzk-ws-num"
                    id={`ws-${r.id}`}
                    aria-label={r.label}
                    value={Number(p.value.toPrecision(4))}
                    min={r.range[0]}
                    max={r.range[1]}
                    required
                    width={PARAM_CELL_WIDTH}
                    onValue={(v) => v !== undefined && edit(several ? (m) => setMixValue(m, r.field, shown, { value: v }) : r.patch({ value: v }))}
                  />
                </>
              }
              value={Number(p.value.toPrecision(5))}
              lo={lo}
              hi={hi}
              typedLo={p.min}
              typedHi={p.max}
              outsideNote={out ? OUTSIDE_RULE : null}
              lockedWhy={null}
              sharing={info && onSets.length >= 2 ? <SharingSelect name={r.label} info={info} onChoose={share} /> : undefined}
              groups={info && onSets.length >= 2 ? <GroupLetters info={info} sets={sets} onChoose={share} /> : undefined}
              onSlideStart={(el) => slideDown(el)}
              onSlide={(v) => {
                const x = Number(v.toPrecision(5));
                slide(`Slide ${r.label}`, () => edit(several ? (m) => setMixValue(m, r.field, shown, { value: x }) : r.patch({ value: x })), `${r.label} ${x}`);
              }}
              onLimit={(side, v) => {
                const nlo = side === "lo" ? (v ?? r.range[0]) : lo;
                const nhi = side === "hi" ? (v ?? r.range[1]) : hi;
                const why = checkLimits(nlo, nhi);
                if (why) return why;
                edit(several ? (m) => setMixLimits(m, r.field, side === "lo" ? { min: v } : { max: v }) : r.patch(side === "lo" ? { min: v } : { max: v }));
                return null;
              }}
            />
            {fitted && message && <div className="qzk-wsl-refused" role="alert">{message}</div>}
          </div>
        );
      })}
    </div>
  );
}
