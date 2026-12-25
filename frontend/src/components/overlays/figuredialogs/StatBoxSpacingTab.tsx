// The Spacing tab of the box-look popup (plan item 53, S6-S8): the width of a box in percent of its slot, the gap between groups, and the
// pitch of the boxes inside a group where sub-groups exist. The gap and the pitch belong to the whole plot: they are saved with "all groups"
// (the gap) and on the page's own pitch field (`StatPicks.dist2Extra.groupPitch`, the field an imported Origin page sets).

import type { ReactNode } from "react";

import { BOX_DEFAULTS } from "../../../lib/boxLook";
import { Num, rowStyle } from "./StatBoxFields";
import type { TabProps } from "./StatBoxTabs";

const label = { margin: 0, minWidth: 140 } as const;

export function SpacingTab({ look, set, gap, setGap, pitch, setPitch, hasSubgroups, scopeAll }: TabProps & {
  /** The gap between groups (percent of a slot) as the "all groups" look holds it. */
  gap: number | undefined;
  setGap: (v: number | undefined) => void;
  pitch: number | undefined;
  setPitch: (v: number | undefined) => void;
  hasSubgroups: boolean;
  scopeAll: boolean;
}): ReactNode {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Box width</span>
        <Num label="Box width" value={look.width} lo={5} hi={100} unit="%" placeholder={String(BOX_DEFAULTS.width)} title="Box width in percent of its slot, 5 to 100" onSet={(v) => set({ width: v })} />
        <span className="qzk-ds-meta">of the slot</span>
      </div>
      <div style={rowStyle} title={scopeAll ? undefined : "The gap belongs to the whole plot: choose \"All groups\" above."}>
        <span className="qzk-field-lbl" style={label}>Gap between groups</span>
        <Num label="Gap between groups" value={gap} lo={0} hi={300} unit="%" placeholder="auto" off={!scopeAll} title="Empty space between neighbouring groups in percent of a slot; empty keeps the slots evenly spaced" onSet={setGap} />
        <span className="qzk-ds-meta">of a slot; empty = even slots</span>
      </div>
      <div style={rowStyle} title={hasSubgroups ? undefined : "This graph has no sub-groups: pick a second grouping column, or group an Origin page by Comments."}>
        <span className="qzk-field-lbl" style={label}>Pitch inside a group</span>
        <Num label="Pitch inside a group" value={pitch} lo={30} hi={100} scale={100} unit="%" placeholder="100" off={!hasSubgroups || !scopeAll} title="Distance between the boxes of one group in percent of a slot, 30 to 100" onSet={setPitch} />
        <span className="qzk-ds-meta">{hasSubgroups ? "of a slot" : "needs sub-groups"}</span>
      </div>
    </div>
  );
}
