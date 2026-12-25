// Relaxation fits — state hook. Picks the temperature and τ columns of the
// active dataset, runs /api/relaxation/compare, and adds the data and both
// fitted curves to the Library through the shared commit (reopenable).

import { useState } from "react";

import { compareRelaxation, type RelaxationResponse } from "../../../lib/api/seriesAnalysis";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { commitBatchTable } from "../../../store/commitBatchTable";
import { useActiveDataset } from "../../../store/useApp";
import { pickColumns, pickLabel, pickUnit, useLoadColumns, validPick } from "../analysisextras/columnPicks";
import { seedNumber, useReopenSeed } from "../resultcommit/useReopenSession";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useLatestRun } from "../workbench/useLatestRun";
import { useRunStamp } from "../workbench/useRunStamp";
import { temperatureRefusal } from "./relaxation";

export const RELAXATION_PRODUCER = { id: "relaxation", label: "Relaxation time fits", version: 1 } as const;

interface Run {
  t: number[];
  tau: number[];
  res: RelaxationResponse;
  tauUnit: string;
  tCol: number;
  tauCol: number;
  fp: string;
  sourceId: string;
  sourceName: string;
}

export function useRelaxation() {
  const active = useActiveDataset();
  const seed = useReopenSeed(RELAXATION_PRODUCER.id, active?.id);
  const load = useLoadColumns();
  const columns = pickColumns(active ?? null);
  const [tPick, setTCol] = useState(() => seedNumber(seed?.settings["tCol"], -1));
  const [tauPick, setTauCol] = useState(() => seedNumber(seed?.settings["tauCol"], 0));
  const tCol = validPick(columns, tPick, -1);
  const tauCol = validPick(columns, tauPick, 0);
  const tUnit = active ? pickUnit(active.data, tCol) : "";

  const block = !active ? "Load a worksheet with a temperature column and a relaxation-time column."
    : tCol === tauCol ? "Pick two different columns."
      : temperatureRefusal(tUnit);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const stamp = useRunStamp(JSON.stringify([tCol, tauCol, datasetInputsToken(active)]));
  const begin = useLatestRun(active?.id);

  const start = async () => {
    if (block || busy || !active) return;
    const current = begin();
    setBusy(true);
    setError(null);
    try {
      const { columns: [t, tau], data } = await load(active.id, [tCol, tauCol]);
      if (!current()) return;
      const key = stamp.launchKey();
      const res = await compareRelaxation(t!, tau!);
      if (!current()) return;
      stamp.record(key);
      setRun({
        t: t!, tau: tau!, res, tauUnit: pickUnit(data, tauCol), tCol, tauCol,
        fp: analysisDataFingerprint({ ...active, data }), sourceId: active.id, sourceName: active.name,
      });
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : "the relaxation fit failed");
    } finally {
      if (current()) setBusy(false);
    }
  };

  const shown = run && run.sourceId === active?.id ? run : null;
  return {
    hasData: !!active, columns, tCol, tauCol, setTCol, setTauCol, tUnit,
    tauName: pickLabel(columns, tauCol),
    block, busy, error, run: shown, stale: shown !== null && stamp.stale, start,
    commit: (data: Parameters<typeof commitBatchTable>[0]["data"]) => {
      if (!shown || stamp.stale) return;
      commitBatchTable({
        producer: RELAXATION_PRODUCER,
        sources: [{ id: shown.sourceId, computedOn: shown.fp }],
        settings: { tCol: shown.tCol, tauCol: shown.tauCol },
        name: `Relaxation fits (${shown.sourceName})`,
        data,
      });
    },
  };
}
