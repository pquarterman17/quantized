// The look popups of the plain violin, a strip group and the paired plot (plan item 53, S30-S32, S35-S37), opened by a double-click on the plot.
// Each has "Apply to: this group / all groups" (the paired plot has one look; the kernel is the whole plot's) and the box popup's Apply / OK
// behaviour: Apply keeps it open, OK applies and closes, one undo step per session.

import type { ReactNode } from "react";

import { resolveToHex } from "../../../lib/color";
import { directionColors } from "../../../lib/statDirection";
import { seriesColor } from "../../../lib/seriesStyleCycle";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import ApplyButtons from "./ApplyButtons";
import PopupTabs from "./PopupTabs";
import { Num, rowStyle, Well } from "./StatBoxFields";
import { BodyTab, InnerTab, KernelTab, StripPointsTab } from "./StatModeLookTabs";
import { LabelsTab } from "./StatBoxLabelsTab";
import { useLabelRuleDraft } from "./useLabelRuleDraft";
import { useModeLookDraft, type LookMode } from "./useModeLookDraft";
import { useState } from "react";
import DialogSubject from "./DialogSubject";

function Frame({ title, scope, onScope, showScope, children, onOk, onApply, onClose }: {
  title: string; scope: "group" | "all"; onScope: (s: "group" | "all") => void; showScope: boolean; children: ReactNode; onOk: () => void; onApply: () => void; onClose: () => void;
}): ReactNode {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 420 }}>
      <DialogSubject name={title} />
      {showScope && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="qzk-field-lbl" style={{ margin: 0 }}>Apply to</span>
          <Select aria-label="Apply to" value={scope} onChange={(e) => onScope(e.target.value as "group" | "all")} options={[{ value: "group", label: "This group" }, { value: "all", label: "All groups" }]} />
        </div>
      )}
      {children}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={onOk} onApply={onApply} onCancel={onClose} />
      </div>
    </div>
  );
}

const base = (): string => resolveToHex(seriesColor(0)) ?? "#8b5cf6";
const VIOLIN_TABS = ["Body", "Inner marks", "Kernel", "Labels"] as const;
const STRIP_TABS = ["Points", "Labels"] as const;

export function StatViolinDialog({ label, onClose }: { label: string; onClose: () => void }): ReactNode {
  const labels = useLabelRuleDraft();
  const d = useModeLookDraft("violin", label, "violin look", labels.write);
  const [tab, setTab] = useState<(typeof VIOLIN_TABS)[number]>("Body");
  const done = (): void => { if (d.apply()) onClose(); };
  return (
    <Frame title={`Violin of “${label}”`} scope={d.scope} onScope={d.setScope} showScope onOk={done} onApply={d.apply} onClose={onClose}>
      <PopupTabs tabs={VIOLIN_TABS} tab={tab} onTab={setTab} label="Violin look" idPrefix="violinlook" />
      <div role="tabpanel" id="violinlook-panel" aria-labelledby={`violinlook-tab-${tab}`}>
        {tab === "Body" && <BodyTab look={d.look} set={d.set} base={base()} />}
        {tab === "Inner marks" && <InnerTab look={d.look} set={d.set} base={base()} />}
        {tab === "Kernel" && <KernelTab look={d.drafts.all} setAll={d.setAll} scopeAll={d.scope === "all"} />}
        {tab === "Labels" && <LabelsTab rule={labels.rule} setRule={labels.setRule} choices={labels.choices} why={labels.why} />}
      </div>
    </Frame>
  );
}

export function StatStripDialog({ label, onClose }: { label: string; onClose: () => void }): ReactNode {
  const labels = useLabelRuleDraft();
  const d = useModeLookDraft("strip", label, "strip look", labels.write);
  const [tab, setTab] = useState<(typeof STRIP_TABS)[number]>("Points");
  const pointsShown = useApp((s) => (s.statMarks.strip?.points ?? "all") !== "none");
  const done = (): void => { if (d.apply()) onClose(); };
  return (
    <Frame title={`Points of “${label}”`} scope={d.scope} onScope={d.setScope} showScope onOk={done} onApply={d.apply} onClose={onClose}>
      <PopupTabs tabs={STRIP_TABS} tab={tab} onTab={setTab} label="Strip look" idPrefix="striplook" />
      <div role="tabpanel" id="striplook-panel" aria-labelledby={`striplook-tab-${tab}`}>
        {tab === "Points" && <StripPointsTab look={d.look} set={d.set} base={base()} pointsShown={pointsShown} />}
        {tab === "Labels" && <LabelsTab rule={labels.rule} setRule={labels.setRule} choices={labels.choices} why={labels.why} />}
      </div>
    </Frame>
  );
}

const DIRECTIONS = [["increase", "Increase"], ["decrease", "Decrease"], ["same", "No change"]] as const;

export function StatPairedDialog({ onClose }: { onClose: () => void }): ReactNode {
  const d = useModeLookDraft("paired", "*", "paired look");
  const byDirection = useApp((s) => !!s.statPicks.pairedDirection);
  const theme = directionColors();
  const done = (): void => { if (d.apply()) onClose(); };
  const why = byDirection ? undefined : "The colours belong to the lines coloured by direction: tick “by direction” in the graph's toolbar.";
  const lines = d.look.lines !== false;
  return (
    <Frame title="Lines of the paired plot" scope="all" onScope={() => undefined} showScope={false} onOk={done} onApply={d.apply} onClose={onClose}>
      <div style={rowStyle}>
        <Checkbox checked={lines} ariaLabel="Lines on" onChange={(c) => d.set({ lines: c ? undefined : false })}>Lines from before to after</Checkbox>
        <span className="qzk-ds-meta">width</span>
        <Num label="Line width" value={d.look.lineWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={byDirection ? "1.2" : "1"} off={!lines} onSet={(v) => d.set({ lineWidth: v })} />
      </div>
      <div title={why}>
        {why && <div className="qzk-ds-meta">{why}</div>}
        {DIRECTIONS.map(([key, name], k) => (
          <div key={key} style={{ ...rowStyle, opacity: byDirection && lines ? 1 : 0.5, pointerEvents: byDirection && lines ? "auto" : "none" }}>
            <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>{name}</span>
            <Well label={`${name} colour`} value={d.look[key]} fallback={theme?.[k] ?? "#888888"} onChange={(c) => d.set({ [key]: c })} />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export type { LookMode };
