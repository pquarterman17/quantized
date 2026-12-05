// One box of a statistics box plot (plan item 53): its look, from a double-click on it. Tabs Box, Whiskers, Marks, Points, Connect, Curve and Spacing, each with
// "Apply to: this group / all groups" (the gap and the pitch are the plot's, so they ride with "all groups"). The look is saved on
// `PlotView.statMarks.box.seriesLooks` by the group's NAME (`lib/boxLook`: the key `*` is every group), so a reorder or a hidden level
// keeps it on its own box; the canvas is `Stage/statBoxLookPaint.ts` and the export `calc/figure_box_look.py`. The pitch is the field an
// imported Origin page already sets (`StatPicks.dist2Extra.groupPitch`). Apply keeps the popup open, OK applies and closes, one undo
// step per session (`useApplySession`).

import { useState } from "react";

import { ALL_GROUPS, levelKey, normalizeBoxLooks, type BoxLook, type BoxLooks } from "../../../lib/boxLook";
import { resolveToHex } from "../../../lib/color";
import { seriesColor } from "../../../lib/seriesStyleCycle";
import { statLabelChoices } from "../../../lib/statLabelChoices";
import { useApplySession } from "../../../lib/useApplySession";
import { setStatMarks, setStatPicks } from "../../../store/statLevelOptions";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import ApplyButtons from "./ApplyButtons";
import { ConnectTab, CurveTab } from "./StatBoxConnectTab";
import { MarksTab } from "./StatBoxMarksTab";
import { PointsTab } from "./StatBoxPointsTab";
import { LabelsTab, type LabelRule } from "./StatBoxLabelsTab";
import { SpacingTab } from "./StatBoxSpacingTab";
import { BoxTab, WhiskersTab } from "./StatBoxTabs";
import PopupTabs from "./PopupTabs";

const TABS = ["Box", "Whiskers", "Marks", "Points", "Connect", "Curve", "Spacing", "Labels"] as const;
type Tab = (typeof TABS)[number];

/** `look` with `patch` laid over it; a key set to undefined is removed. */
function merged(look: BoxLook, patch: Partial<BoxLook>): BoxLook {
  const out: Record<string, unknown> = { ...look, ...patch };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out as BoxLook;
}

export default function StatBoxDialog({ label, onClose }: { label: string; onClose: () => void }) {
  const stored = useApp((s) => s.statMarks.box);
  const picks = useApp((s) => s.statPicks);
  const all0 = normalizeBoxLooks(stored?.seriesLooks) ?? {};
  const key = levelKey(label);
  const [scope, setScope] = useState<"group" | "all">("group");
  const [drafts, setDrafts] = useState<{ group: BoxLook; all: BoxLook }>({ group: all0[key] ?? {}, all: all0[ALL_GROUPS] ?? {} });
  const [pitch, setPitch] = useState<number | undefined>(picks.dist2Extra?.groupPitch);
  const [rule, setRule] = useState<LabelRule>({ row: picks.dist2Extra?.labelRow ?? "", prefix: picks.dist2Extra?.labelPrefix ?? "" });
  const data = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.data);
  const [tab, setTab] = useState<Tab>("Box");
  const inSession = useApplySession("box look");
  const base = resolveToHex(seriesColor(0)) ?? "#8b5cf6";
  const look = drafts[scope];
  const set = (patch: Partial<BoxLook>): void => setDrafts((d) => ({ ...d, [scope]: merged(d[scope], patch) }));
  const hasSubgroups = picks.cols?.group2 != null || picks.dist2Extra?.groupRow === "comments";

  const apply = (): boolean => {
    const next: BoxLooks = { ...all0 };
    for (const [k, d] of [[key, drafts.group], [ALL_GROUPS, drafts.all]] as const) {
      if (Object.keys(d).length) next[k] = d;
      else delete next[k];
    }
    inSession(() => {
      setStatMarks("box", { seriesLooks: Object.keys(next).length ? next : undefined }, "change box look");
      if (pitch !== picks.dist2Extra?.groupPitch || rule.row !== (picks.dist2Extra?.labelRow ?? "") || rule.prefix !== (picks.dist2Extra?.labelPrefix ?? "")) {
        setStatPicks((p) => {
          const { groupPitch: _old, labelRow: _row, labelPrefix: _prefix, ...rest } = p.dist2Extra ?? {};
          const dist2Extra = {
            ...rest, ...(pitch === undefined ? {} : { groupPitch: pitch }),
            ...(rule.row ? { labelRow: rule.row, ...(rule.prefix ? { labelPrefix: rule.prefix } : {}) } : {}),
          };
          return { ...p, dist2Extra: Object.keys(dist2Extra).length ? dist2Extra : undefined };
        }, "change box look");
      }
    });
    return true;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 420 }}>
      <div className="qzk-ds-meta">{`Boxes of “${label}”`}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Apply to</span>
        <Select
          aria-label="Apply to" value={scope} onChange={(e) => setScope(e.target.value as "group" | "all")}
          options={[{ value: "group", label: "This group" }, { value: "all", label: "All groups" }]}
        />
      </div>
      <PopupTabs tabs={TABS} tab={tab} onTab={setTab} label="Box look" idPrefix="boxlook" />
      <div role="tabpanel" id="boxlook-panel" aria-labelledby={`boxlook-tab-${tab}`}>
        {tab === "Box" && <BoxTab look={look} set={set} base={base} />}
        {tab === "Whiskers" && <WhiskersTab look={look} set={set} base={base} />}
        {tab === "Marks" && <MarksTab look={look} set={set} base={base} outliersDefault={(stored?.points ?? "outliers") === "outliers"} />}
        {tab === "Points" && <PointsTab look={look} set={set} base={base} pointsShown={stored?.points === "all"} jitter={stored?.jitter === false ? 0 : (stored?.jitterWidth ?? 0.7)} />}
        {tab === "Connect" && (
          <ConnectTab
            connect={drafts.all.connect} scopeAll={scope === "all"} hasSubgroups={hasSubgroups} groupColumn={picks.cols?.group != null}
            setConnect={(c) => setDrafts((d) => ({ ...d, all: merged(d.all, { connect: c }) }))}
          />
        )}
        {tab === "Curve" && <CurveTab look={look} set={set} base={base} />}
        {tab === "Spacing" && (
          <SpacingTab
            look={look} set={set} base={base} gap={drafts.all.gap} hasSubgroups={hasSubgroups} scopeAll={scope === "all"} pitch={pitch} setPitch={setPitch}
            setGap={(v) => setDrafts((d) => ({ ...d, all: merged(d.all, { gap: v }) }))}
          />
        )}
        {tab === "Labels" && <LabelsTab rule={rule} setRule={setRule} choices={statLabelChoices(data)} why={picks.cols?.group != null ? "A plot grouped by a column names its boxes by group." : null} />}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
