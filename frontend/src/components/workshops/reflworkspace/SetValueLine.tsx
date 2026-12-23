// Reflectometry workspace: the line under a data set's own value (scale, background, angle offset, sample broadening) once its box is
// ticked: limits, a slider between them, the value, and how it is shared with the other data sets (only with two or more on). The same
// line as a layer's value (SliderLine, SharingPick); only where the cells live differs (reflWsSetSharing).

import { useState } from "react";

import { readSetSharing, setFamily, setSetLimits, setSetValue, setValueOf } from "../../../lib/reflWsSetSharing";
import { chooseStructure } from "../../../lib/reflWsFamily";
import { scopeOfSharing } from "./reflWsDrag";
import { checkLimits, OUTSIDE_RULE } from "./reflWsLimits";
import { setDefaultLimits, infoOf } from "./reflWsSetValues";
import { slide, slideDown } from "./reflWsSlide";
import { setInfos } from "./reflWsCells";
import { GroupLetters, SharingSelect } from "./SharingPick";
import SliderLine from "./SliderLine";
import type { Choice } from "../../../lib/reflWsFamily";
import type { SampleId, SetField, WsModel } from "./reflWsTypes";

type Share = Exclude<Choice, { state: "fixed" }>;

export default function SetValueLine({ model, field, id, names, edit }: { model: WsModel; field: SetField; id: SampleId; names: ReadonlyMap<string, string>; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const [refused, setRefused] = useState<string | null>(null);
  const p = setValueOf(model, field, id);
  const info = readSetSharing(model, field);
  const sets = setInfos(model, names);
  const onSets = sets.filter((x) => model.data.some((d) => d.sample === x.id && !d.off));
  const [dlo, dhi] = setDefaultLimits(field, p.value);
  const lo = p.min ?? dlo;
  const hi = p.max ?? dhi;
  const label = infoOf(field).label;
  const name = `${sets.find((s) => s.id === id)?.name ?? id} ${label.toLowerCase()}`;
  const share = (c: Share): void => {
    const r = chooseStructure(model, setFamily(field), c);
    if ("refused" in r) setRefused(r.refused);
    else {
      setRefused(null);
      edit(() => r);
    }
  };
  const out = (p.min !== null || p.max !== null) && (p.value < lo || p.value > hi);
  return (
    <>
      <SliderLine
        label={label}
        name={name}
        value={Number(p.value.toPrecision(5))}
        lo={lo}
        hi={hi}
        typedLo={p.min}
        typedHi={p.max}
        outsideNote={out ? OUTSIDE_RULE : null}
        lockedWhy={null}
        sharing={onSets.length >= 2 ? <SharingSelect name={name} info={info} onChoose={share} /> : undefined}
        groups={onSets.length >= 2 ? <GroupLetters info={info} sets={sets} onChoose={share} /> : undefined}
        onSlideStart={(el) => slideDown(el)}
        onSlide={(v) => {
          const x = Number(v.toPrecision(5));
          slide(`Slide ${name}`, () => edit((m) => setSetValue(m, field, id, { value: x })), `${name} ${x}${scopeOfSharing(info, id)}`);
        }}
        onLimit={(side, v) => {
          const nlo = side === "lo" ? (v ?? dlo) : lo;
          const nhi = side === "hi" ? (v ?? dhi) : hi;
          const why = checkLimits(nlo, nhi);
          if (why) return why;
          edit((m) => setSetLimits(m, field, side === "lo" ? { min: v } : { max: v }));
          return null;
        }}
      />
      {refused && (
        <div className="qzk-wsl-refused" role="alert">
          {refused}
        </div>
      )}
    </>
  );
}
