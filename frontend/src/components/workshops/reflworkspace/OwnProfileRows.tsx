// Model pane: the second domain's own magnetic profile (lib/reflWsDomainOwn.ts). Under each magnetic layer's name two lines, its magnetic SLD and
// its angle in the second domain, with what a value of the layer table has: the box that says whether the fit moves it, the number, the slider and,
// when it is fitted, the limits. A value a constraint sets is marked as tied and its slider is still.

import { setOwnValue, type OwnField } from "../../../lib/reflWsDomainOwn";
import { isDomainTie } from "../../../lib/reflWsDomain";
import { modelValues, shownOwnLayers } from "../../../lib/reflWsDomainValues";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import FitToggle, { TiedMark } from "./FitToggle";
import SliderLine from "./SliderLine";
import { slide, slideDown } from "./reflWsSlide";
import { checkLimits, effectiveLimits, outside, OUTSIDE_RULE } from "./reflWsLimits";
import { displayValue, FIELD_HEAD, FIELD_LABEL, fromShown, PARAM_CELL_WIDTH, toFriendly, toShown } from "./modelPaneView";
import type { WsModel } from "./reflWsTypes";

const FIELDS: readonly OwnField[] = ["msld", "mangle"];
const SHORT: Record<OwnField, string> = { msld: FIELD_HEAD.msld, mangle: "Angle (°)" };

export default function OwnProfileRows({ model, edit }: { model: WsModel; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const mix = model.mixture;
  if (!mix?.own) return null;
  const shown = shownOwnLayers(model);
  const given = modelValues(model, model.constraints.filter((c) => !isDomainTie(c)));
  if (!model.data.some((d) => d.channel.spin !== "none")) return <div className="qzk-wsd-note">Magnetic values need a polarised data set.</div>;
  if (!shown.length) return <div className="qzk-wsd-note">No magnetic layer yet: give a layer a magnetic SLD.</div>;
  return (
    <div className="qzk-wsmo" role="group" aria-label="Second domain magnetic profile">
      {shown.map((i) => (
        <div key={model.layers[i].id} className="qzk-wsmo-layer">
          <div className="qzk-wsmo-name" title={model.layers[i].name}>{model.layers[i].name}</div>
          {FIELDS.map((field) => {
            const name = `Second domain ${model.layers[i].name} ${FIELD_LABEL[field]}`;
            const tie = model.constraints.find((c) => !isDomainTie(c) && c.target === `B.L${i}.${field}`);
            // A constrained value is shown as what the constraint gives, not the cell's number.
            const own = mix.layers[i][field];
            const at = tie ? given(`B.L${i}.${field}`) : own.value;
            const p = { ...own, value: Number.isFinite(at) ? at : own.value };
            const limits = effectiveLimits(field, p);
            const out = p.vary && outside(limits, p.value);
            const put = (patch: Parameters<typeof setOwnValue>[3]): void => edit((m) => setOwnValue(m, i, field, patch));
            const shownNumber = (v: number | null): number | null => (v === null ? null : toShown(field, v));
            return (
              <SliderLine
                key={field}
                label={SHORT[field]}
                name={name}
                showLimits={p.vary && !tie}
                lead={
                  <>
                    {tie ? <TiedMark label={name} expr={toFriendly(tie.expr, model)} /> : <FitToggle label={name} vary={p.vary} onToggle={() => put({ vary: !p.vary })} />}
                    <span className="qzk-wsmo-lbl">{SHORT[field]}</span>
                    <BufferedNumberField
                      className="qzk-ws-num"
                      aria-label={name}
                      value={displayValue(field, p.value)}
                      required
                      disabled={!!tie}
                      width={PARAM_CELL_WIDTH}
                      onValue={(v) => v !== undefined && put({ value: fromShown(field, v) })}
                    />
                  </>
                }
                value={toShown(field, p.value)}
                lo={toShown(field, limits.lo)}
                hi={toShown(field, limits.hi)}
                typedLo={shownNumber(p.min)}
                typedHi={shownNumber(p.max)}
                outsideNote={out ? OUTSIDE_RULE : null}
                lockedWhy={tie ? "A constraint sets this value." : null}
                onSlideStart={(el) => slideDown(el)}
                onSlide={(v) => {
                  const x = fromShown(field, Number(v.toPrecision(5)));
                  slide(`Slide ${name}`, () => put({ value: x }), `${name} ${Number(v.toPrecision(5))}`);
                }}
                onLimit={(side, v) => {
                  const stored = v === null ? null : fromShown(field, v);
                  const nlo = side === "lo" ? (stored ?? limits.lo) : limits.lo;
                  const nhi = side === "hi" ? (stored ?? limits.hi) : limits.hi;
                  const why = checkLimits(nlo, nhi);
                  if (why) return why;
                  put(side === "lo" ? { min: stored } : { max: stored });
                  return null;
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
