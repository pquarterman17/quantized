// Small-angle scattering — "Batch over selected worksheets" (Guinier and power law). A thin wrapper over the
// shared StatsBatchSection, as the reductions use it; what a worksheet means is in sansBatchItem.ts.

import { useCallback } from "react";

import { parseField } from "../analysisextras/columnPicks";
import StatsBatchSection from "../analysisselection/StatsBatchSection";
import { GUINIER_BATCH_HEADERS, POWER_BATCH_HEADERS, sansBatchItem, type SansBatchSettings } from "./sansBatchItem";
import { guessPicks } from "./sansInput";
import type { SansState } from "./useSans";

export default function SansBatch({ s }: { s: SansState }) {
  const { active, picks, mode } = s;
  const name = (col: number | null): string | null => {
    if (col === null || !active) return null;
    return col < 0 ? String(active.data.metadata?.["x_column_name"] ?? "") || null : active.data.labels[col] || null;
  };
  const qName = name(picks.q);
  const iName = name(picks.i);
  const lo = parseField(s.qMin);
  const hi = parseField(s.qMax);
  const n = parseField(s.nFixed);
  const b = parseField(s.bgValue);
  const settings: SansBatchSettings | null = mode === "derived" || mode === "model" || !qName || !iName ? null : {
    mode, qName, iName, diName: name(picks.di), dqlName: name(picks.dql), dqName: name(picks.dq),
    ...(picks.dql === null && active && guessPicks(active.data).dql !== null ? { slitOff: true } : {}),
    qUnit: s.qUnit, form: s.form, auto: s.auto,
    qMin: lo !== null && Number.isFinite(lo) ? lo : null, qMax: hi !== null && Number.isFinite(hi) ? hi : null,
    nFixed: n !== null && Number.isFinite(n) ? n : null, bgMode: s.bgMode, bgValue: b !== null && Number.isFinite(b) ? b : null,
  };
  const key = JSON.stringify(settings);
  // Read back from `key`, the settings' value (never run while they are null: nothing renders).
  const runItem = useCallback((dataset: Parameters<typeof sansBatchItem>[0]) => sansBatchItem(dataset, JSON.parse(key) as SansBatchSettings), [key]);
  if (!settings) return null;
  const blocked = settings.mode === "power" && settings.bgMode === "hold" && settings.bgValue === null ? "Give the background value to hold." : null;
  return (
    <StatsBatchSection
      key={settings.mode}
      toolId="sans" label="Small-angle scattering"
      meaning={`Each worksheet is run on its columns named "${qName}" (Q), "${iName}"${settings.diName ? ` and "${settings.diName}" (error)` : ""} with this window's ${settings.mode === "guinier" ? `${settings.form} Guinier` : "power-law"} settings and Q in ${settings.qUnit === "1/A" ? "1/Å" : "1/nm"}. A worksheet whose Q unit differs fails, and so does a slit-smeared one in a Guinier batch (the power law is smeared by the slit).`}
      summaryColumns={settings.mode === "guinier" ? GUINIER_BATCH_HEADERS : POWER_BATCH_HEADERS}
      runItem={runItem}
      resultParameters={{ ...settings, nFixed: settings.nFixed ?? null, bgValue: settings.bgValue ?? null, diName: settings.diName ?? null, dqlName: settings.dqlName ?? null, slitOff: settings.slitOff ?? false, dqName: settings.dqName ?? null, qMin: settings.qMin ?? null, qMax: settings.qMax ?? null }}
      blockedReason={blocked}
    />
  );
}
