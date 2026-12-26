// Reflectometry workspace: the selected layer, opened: one line under its row for each fitted value (the box beside its number is
// ticked): the lower limit, a slider, the upper limit, the value, how it is shared between the data sets (only with two or more on)
// and what the last fit said. A fixed value has a line only on demand ("Fixed values"), slider alone. The slider's ends ARE the limits
// the fit uses (reflWsLimits); typing a limit here is typing it in the one place there is; sliding writes what typing the number
// would, as one Undo step (reflWsSlide). The number in the table row stays the place to type.

import { useState } from "react";

import { errorText, exactShown, freshFit, shownValue, storedValue, type FitCell, type SetInfo } from "./reflWsCells";
import { scopeOfSharing } from "./reflWsDrag";
import { checkLimits, effectiveLimits, outside, widenedLimit, OUTSIDE_RULE, type Limits } from "./reflWsLimits";
import { slide, slideDown } from "./reflWsSlide";
import { FIELD_LABEL, FIELD_UNIT } from "./modelPaneView";
import { MAG_UNIT_LABEL, type MagUnit } from "../../../lib/reflMagUnit";
import { GroupLetters, SharingSelect } from "./SharingPick";
import SliderLine from "./SliderLine";
import type { Choice, Sharing } from "./reflWsSharing";
import type { LayerField, SampleId, WsLayer, WsParam } from "./reflWsTypes";
import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";

type Share = Exclude<Choice, { state: "fixed" }>;

/** How one value of the layer is read and written: by the table's sharing rules, or (the second stack) plainly. */
export interface SliderSource {
  unit: MagUnit;
  /** The data set whose values these are (the table's "Show values for"). */
  shown: SampleId;
  param: (field: LayerField) => WsParam | null;
  sharing?: (field: LayerField) => Sharing | null;
  /** The data sets that are switched on, for the sharing choice (it is offered only with two or more). */
  sets?: SetInfo[];
  /** Why this value cannot be moved (a constraint, a graded SLD, a drifting period), or null. */
  lock: (field: LayerField) => string | null;
  /** The last fit's word about it. */
  fit: (field: LayerField) => FitCell | undefined;
  write: (field: LayerField, stored: number) => void;
  setLimits: (field: LayerField, p: { min?: number | null; max?: number | null }) => void;
  /** Sharing (offered when `sets` has two or more): returns the sentence that refuses it, or null. */
  share?: (field: LayerField, choice: Share) => string | null;
  /** A dead layer given up (the layer declares none again). */
  unset?: (field: LayerField) => void;
}

const SHORT_LABEL: Partial<Record<LayerField, string>> = { dead_above: "dead ↑", dead_below: "dead ↓" };
const unitText = (f: LayerField, unit: MagUnit): string => (f === "msld" ? MAG_UNIT_LABEL[unit] : FIELD_UNIT[f]);

export default function LayerSliders({ layer, fields, source, showFixed = false }: { layer: WsLayer; fields: LayerField[]; source: SliderSource; showFixed?: boolean }) {
  const unit = source.unit;
  const more = showFixed;
  const [refused, setRefused] = useState<string | null>(null);
  const fitted = fields.filter((f) => source.param(f)?.vary);
  const fixed = fields.filter((f) => !source.param(f)?.vary);
  const shown = [...fitted, ...(more ? fixed : [])];
  const several = (source.sets?.length ?? 0) >= 2 && source.share !== undefined;
  return (
    <div className="qzk-wsls" role="group" aria-label={`Sliders of ${layer.name}`} data-testid="ws-sliders">
      {shown.map((f) => {
        const p = source.param(f);
        if (!p) return null;
        const isFitted = p.vary;
        const show = (v: number): number => exactShown(f, v, unit);
        const store = (v: number): number => Number((v / exactShown(f, 1, unit)).toPrecision(12));
        const l: Limits = effectiveLimits(f, p);
        const name = `${layer.name} ${FIELD_LABEL[f]}`;
        const fit = freshFit(source.fit(f), p.value);
        const out = outside(l, p.value) && (l.typedLo || l.typedHi);
        const side = fit?.atLimit ? fit.side : undefined;
        const widenable = side !== undefined && fit?.range !== undefined && !(side === "hi" ? l.typedHi : l.typedLo);
        const info = source.sharing?.(f) ?? null;
        return (
          <SliderLine
            key={f}
            label={SHORT_LABEL[f] ?? FIELD_LABEL[f]}
            name={name}
            value={Number(shownValue(f, p.value, unit))}
            lo={show(l.lo)}
            hi={show(l.hi)}
            typedLo={p.min === null ? null : show(p.min)}
            typedHi={p.max === null ? null : show(p.max)}
            showLimits={isFitted}
            outsideNote={out ? OUTSIDE_RULE : null}
            lockedWhy={source.lock(f)}
            decimals={5}
            sharing={several && info ? <SharingSelect name={name} info={info} onChoose={(c) => setRefused(source.share?.(f, c) ?? null)} /> : undefined}
            groups={several && info ? <GroupLetters info={info} sets={source.sets ?? []} onChoose={(c) => setRefused(source.share?.(f, c) ?? null)} /> : undefined}
            fit={
              (f === "dead_above" || f === "dead_below") && source.unset ? (
                <button type="button" className="qzk-wsl-off" aria-label={`Give up ${name}`} data-tip="Give it up" data-tip-desc="The layer declares no dead layer again, and none is sent." onClick={() => source.unset?.(f)}>
                  <Icon d={MINUS} />
                </button>
              ) : fit ? (
                <>
                  {fit.notDetermined ? "not determined" : fit.atLimit ? `at limit ${fit.limit !== undefined ? Number(show(fit.limit).toPrecision(5)) : ""}` : fit.stderr !== null ? errorText(f, fit.stderr, unit) : ""}
                  {widenable && side && (
                    <button
                      type="button"
                      className="qzk-wsl-widen"
                      data-tip="Widen"
                      data-tip-desc="The fit stopped at a limit nobody typed. Type a limit one range further out."
                      onClick={() => fit?.range && source.setLimits(f, side === "hi" ? { max: widenedLimit(f, fit.range, "hi", p.value) } : { min: widenedLimit(f, fit.range, "lo", p.value) })}
                    >
                      Widen
                    </button>
                  )}
                </>
              ) : null
            }
            onSlideStart={(el) => slideDown(el)}
            onSlide={(sh) => {
              const stored = storedValue(f, Number(sh.toPrecision(5)), unit);
              slide(`Slide ${name}`, () => source.write(f, stored), `${name} ${Number(sh.toPrecision(5))} ${unitText(f, unit)}${scopeOfSharing(info, source.shown)}`);
            }}
            onLimit={(which, sh) => {
              const stored = sh === null ? null : store(sh);
              const lo = which === "lo" ? (stored ?? effectiveLimits(f, { ...p, min: null }).lo) : l.lo;
              const hi = which === "hi" ? (stored ?? effectiveLimits(f, { ...p, max: null }).hi) : l.hi;
              const why = checkLimits(lo, hi);
              if (why) return why;
              source.setLimits(f, which === "lo" ? { min: stored } : { max: stored });
              return null;
            }}
          />
        );
      })}
      {refused && (
        <div className="qzk-wsl-refused" role="alert">
          {refused}
        </div>
      )}
    </div>
  );
}
