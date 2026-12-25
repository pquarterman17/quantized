// Model pane: what a magnetic domain's part of the pane holds. The choice between a scaled copy of the first domain (the default) and a magnetic
// profile of its own, the share of the area (with the copy's factor and angle), and in the second form the layers' own values.

import { useState } from "react";

import { domainProblem } from "../../../lib/reflWsDomain";
import { activeModel } from "../../../lib/reflWsActive";
import { profileMode, setProfileMode, type ProfileMode } from "../../../lib/reflWsDomainOwn";
import HelpButton from "../../primitives/HelpButton";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import DomainMomentRows from "./DomainMomentRows";
import OwnProfileRows from "./OwnProfileRows";
import type { WsModel } from "./reflWsTypes";

const MODES: { value: ProfileMode; label: string }[] = [
  { value: "copy", label: "Scaled copy" },
  { value: "own", label: "Own magnetic profile" },
];

export default function DomainProfile({ model, edit }: { model: WsModel; edit: (fn: (m: WsModel) => WsModel) => void }) {
  const [restored, setRestored] = useState(false);
  const mode = profileMode(model);
  const aside = model.mixture?.aside?.constraints.length ?? 0;
  const problem = mode === "own" ? domainProblem(activeModel(model)) : null;
  const choose = (next: ProfileMode): void => {
    setRestored(setProfileMode(model, next).restored);
    edit((m) => setProfileMode(m, next).model);
  };
  return (
    <>
      <div className="qzk-wsmo-mode">
        <SegmentedControl<ProfileMode> aria-label="Second domain magnetisation" options={MODES} value={mode} onChange={choose} />
        <HelpButton topic="Own magnetic profile" label="the second domain's own magnetic profile" />
      </div>
      {problem && <div className="qzk-wsd-note" role="alert">{problem}</div>}
      {aside > 0 && <div className="qzk-wsd-note" role="note">{aside === 1 ? "1 constraint" : `${aside} constraints`} on the other form's values set aside: switching back restores {aside === 1 ? "it" : "them"}.</div>}
      {restored && mode === "own" && <div className="qzk-wsd-note" role="status">Your earlier own values are back.</div>}
      <DomainMomentRows model={model} edit={edit} />
      <OwnProfileRows model={model} edit={edit} />
    </>
  );
}
