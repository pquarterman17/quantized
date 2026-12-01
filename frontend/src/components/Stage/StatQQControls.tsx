// The Q-Q plot's opt-in options (`StatPicks.dist2Extra.qq`, `lib/statQQOpts`): which axis carries the
// sample, the reference line and a pointwise confidence band with its level. Every default is the
// plot as it always was; a choice back to the default clears its key (the saved object stays sparse).

import { Select } from "../primitives";
import {
  DEFAULT_QQ_LEVEL, QQ_BAND_LABELS, QQ_LINE_LABELS, cleanQQOpts,
  type QQBandMethod, type QQLine, type QQOpts,
} from "../../lib/statQQOpts";
import { levelFraction, levelPercent, qqLevelRefusal } from "../../lib/statOptionRules";
import StatOptionField from "./StatOptionField";
import type { StatStageState } from "./useStatStageTypes";

const entries = <K extends string>(labels: Record<K, string>) => (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));

export default function StatQQControls({ st }: { st: StatStageState }) {
  const qq: QQOpts = st.dist2.extra.qq ?? {};
  // one write: the merged options, cleaned (a default drops its key), `undefined` removes the object
  const set = (next: QQOpts) => st.setDist2Extra({ qq: cleanQQOpts(next) });
  const methods = entries(QQ_BAND_LABELS); // "normal theory" stays listed under another distribution: the draw then says why it refuses
  return (
    <>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
        X axis
        <Select
          options={[{ value: "theory", label: "theoretical" }, { value: "data", label: "data" }]}
          value={qq.orientation ?? "theory"}
          onChange={(e) => set({ ...qq, orientation: e.target.value === "data" ? "data" : undefined })}
        />
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
        line
        <Select
          options={entries(QQ_LINE_LABELS)}
          value={qq.line ?? "ls"}
          onChange={(e) => {
            const v = e.target.value as QQLine;
            set({ ...qq, line: v === "ls" ? undefined : v });
          }}
        />
      </label>
      <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
        band
        <Select
          options={[{ value: "none", label: "none" }, ...methods]}
          value={qq.band?.method ?? "none"}
          onChange={(e) => {
            const v = e.target.value as QQBandMethod | "none";
            // the normal-theory band is derived for the mean-and-SD line: choosing it picks that line (visible in "line")
            set({ ...qq, ...(v === "wald" ? { line: "moment" as const } : {}), band: v === "none" ? undefined : { method: v, level: qq.band?.level ?? DEFAULT_QQ_LEVEL } });
          }}
        />
      </label>
      {qq.band && (
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
          level %
          <StatOptionField
            label="band level percent" required value={levelPercent(qq.band.level)}
            refusal={(p) => qqLevelRefusal(levelFraction(p))}
            onValue={(p) => p !== undefined && qq.band && set({ ...qq, band: { ...qq.band, level: levelFraction(p) } })}
          />
        </label>
      )}
    </>
  );
}
