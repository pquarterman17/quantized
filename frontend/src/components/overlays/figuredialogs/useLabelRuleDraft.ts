// The draft of the label row under the axis (S22) behind the Labels tab of the box, violin and strip look popups: the choices of the dataset on
// show, the draft rule, and `write`, which saves it on the page's own fields (`StatPicks.dist2Extra.labelRow` / `labelPrefix`). The caller runs
// `write` inside its own apply session, so the look and the rule are ONE undo step.

import { useState } from "react";

import { statLabelChoices } from "../../../lib/statLabelChoices";
import { setStatPicks } from "../../../store/statLevelOptions";
import { useApp } from "../../../store/useApp";
import type { LabelRule } from "./StatBoxLabelsTab";

export function useLabelRuleDraft() {
  const picks = useApp((s) => s.statPicks);
  const data = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.data);
  const [rule, setRule] = useState<LabelRule>({ row: picks.dist2Extra?.labelRow ?? "", prefix: picks.dist2Extra?.labelPrefix ?? "" });
  const choices = statLabelChoices(data);
  const why = picks.cols?.group != null ? "A graph grouped by a column names its boxes by group." : null;
  const changed = (): boolean => rule.row !== (picks.dist2Extra?.labelRow ?? "") || rule.prefix !== (picks.dist2Extra?.labelPrefix ?? "");
  const write = (undoLabel: string): void => {
    if (!changed()) return;
    setStatPicks((p) => {
      const { labelRow: _row, labelPrefix: _prefix, ...rest } = p.dist2Extra ?? {};
      const dist2Extra = { ...rest, ...(rule.row ? { labelRow: rule.row, ...(rule.prefix ? { labelPrefix: rule.prefix } : {}) } : {}) };
      return { ...p, dist2Extra: Object.keys(dist2Extra).length ? dist2Extra : undefined };
    }, undoLabel);
  };
  return { rule, setRule, choices, why, write };
}
