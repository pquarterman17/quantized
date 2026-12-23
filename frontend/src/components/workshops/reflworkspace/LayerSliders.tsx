// Reflectometry workspace: the selected layer, opened: one slider line under its row for every value the table shows. The slider's
// ends are the limits the fit uses (reflWsLimits), the boxes beside it take typed limits (the same limits the value menu edits:
// one thing, two places), and sliding writes exactly what typing the number would, as one Undo step (reflWsSlide).

import { effectiveLimits, checkLimits, outside, widenedLimit, OUTSIDE_RULE, type Limits } from "./reflWsLimits";
import { errorText, exactShown, freshFit, shownValue, storedValue, type FitCell } from "./reflWsCells";
import { scopeOfSharing } from "./reflWsDrag";
import { slide, slideDown } from "./reflWsSlide";
import { FIELD_LABEL, FIELD_UNIT } from "./modelPaneView";
import { MAG_UNIT_LABEL, type MagUnit } from "../../../lib/reflMagUnit";
import SliderLine from "./SliderLine";
import type { LayerField, SampleId, WsLayer, WsParam } from "./reflWsTypes";
import type { Sharing } from "./reflWsSharing";

/** How one value of the layer is read and written: by the table's sharing rules, or (the second stack) plainly. */
export interface SliderSource {
  unit: MagUnit;
  /** The data set whose values these are (the table's "Show values for"). */
  shown: SampleId;
  param: (field: LayerField) => WsParam | null;
  sharing?: (field: LayerField) => Sharing | null;
  /** Why this value cannot be moved (a constraint, a graded SLD, a drifting period), or null. */
  lock: (field: LayerField) => string | null;
  /** The last fit's word about it. */
  fit: (field: LayerField) => FitCell | undefined;
  write: (field: LayerField, stored: number) => void;
  setLimits: (field: LayerField, p: { min?: number | null; max?: number | null }) => void;
}

function unitText(f: LayerField, unit: MagUnit): string {
  return f === "msld" ? MAG_UNIT_LABEL[unit] : FIELD_UNIT[f];
}

export default function LayerSliders({ layer, fields, source }: { layer: WsLayer; fields: LayerField[]; source: SliderSource }) {
  const unit = source.unit;
  return (
    <div className="qzk-wsls" role="group" aria-label={`Sliders of ${layer.name}`} data-testid="ws-sliders">
      {fields.map((f) => {
        const p = source.param(f);
        if (!p) return null;
        const show = (v: number): number => exactShown(f, v, unit);
        const store = (v: number): number => Number((v / exactShown(f, 1, unit)).toPrecision(12));
        const l: Limits = effectiveLimits(f, p);
        const name = `${layer.name} ${FIELD_LABEL[f]}`;
        const fit = freshFit(source.fit(f), p.value);
        const out = outside(l, p.value) && (l.typedLo || l.typedHi);
        const side = fit?.atLimit ? fit.side : undefined;
        const widenable = side !== undefined && fit?.range !== undefined && !(side === "hi" ? l.typedHi : l.typedLo);
        const sharing = source.sharing?.(f) ?? null;
        return (
          <SliderLine
            key={f}
            label={FIELD_LABEL[f]}
            name={name}
            value={Number(shownValue(f, p.value, unit))}
            lo={show(l.lo)}
            hi={show(l.hi)}
            typedLo={p.min === null ? null : show(p.min)}
            typedHi={p.max === null ? null : show(p.max)}
            outsideNote={out ? OUTSIDE_RULE : null}
            lockedWhy={source.lock(f)}
            decimals={5}
            fit={
              fit ? (
                <>
                  {fit.notDetermined ? "not determined" : fit.atLimit ? `at limit ${fit.limit !== undefined ? Number(show(fit.limit).toPrecision(5)) : ""}` : fit.stderr !== null ? errorText(f, fit.stderr, unit) : ""}
                  {widenable && side && (
                    <button
                      type="button"
                      className="qzk-wsl-widen"
                      title="The fit stopped at a limit nobody typed. Type a limit one range further out."
                      onClick={() => fit?.range && source.setLimits(f, side === "hi" ? { max: widenedLimit(f, fit.range, "hi", p.value) } : { min: widenedLimit(f, fit.range, "lo", p.value) })}
                    >
                      Widen
                    </button>
                  )}
                </>
              ) : null
            }
            onSlideStart={(el) => slideDown(el)}
            onSlide={(shown) => {
              const stored = storedValue(f, Number(shown.toPrecision(5)), unit);
              slide(`Slide ${name}`, () => source.write(f, stored), `${name} ${Number(shown.toPrecision(5))} ${unitText(f, unit)}${scopeOfSharing(sharing, source.shown)}`);
            }}
            onLimit={(which, shown) => {
              const stored = shown === null ? null : store(shown);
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
    </div>
  );
}
