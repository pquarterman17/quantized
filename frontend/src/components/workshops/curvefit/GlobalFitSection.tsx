// Curve Fit — Global fit mode (lazy chunk). Fit one model to several series at
// once, with chosen parameters shared across all of them and the rest fitted
// per series (calc.global_curve_fit via useGlobalFit). CurveFitPanel mounts this
// in place of the single-fit body while "Global fit" is on.

import { useEffect, useRef } from "react";

import { Button, Select } from "../../primitives";
import { WorkbenchMessage, WorkbenchProgress } from "../workbench/WorkbenchParts";
import { NumberField } from "../../primitives/NumberField";
import DatasetCompareResult from "./DatasetCompareResult";
import GlobalFitResults from "./GlobalFitResults";
import GlobalWeightingRow from "./GlobalWeightingRow";
import FitRangeOverrides from "./FitRangeOverrides";
import { fitRangeText } from "../../../lib/analysisRangeRule";
import { useApp } from "../../../store/useApp";
import { memberKey, type GlobalSource } from "./globalFitData";
import type { FitModel } from "../../../lib/types";
import { useGlobalFit, type GlobalModel } from "./useGlobalFit";

const SOURCES = [
  { value: "channels", label: "Channels of this dataset" },
  { value: "datasets", label: "Datasets with these columns" },
];

export default function GlobalFitSection({ model, catalog = [] }: { model: GlobalModel | null; catalog?: readonly FitModel[] }) {
  const s = useGlobalFit(model, catalog);
  const datasets = useApp((st) => st.datasets);
  const resultsRef = useRef<HTMLDivElement>(null);
  // The results sit below the form, out of a docked window's view: bring them in once a fit or comparison lands.
  useEffect(() => {
    if (s.result || s.comparison) resultsRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [s.result, s.comparison]);
  const modelOptions = [{ value: "", label: `Same model (${model?.name ?? ""})` }, ...catalog.map((m) => ({ value: m.name, label: m.name }))];

  if (!model) {
    return (
      <div className="qzk-helptext" style={{ marginTop: 10, color: "var(--text-faint)" }}>
        Pick a model to fit globally.
      </div>
    );
  }

  return (
    <div style={{ marginTop: 10 }}>
      <label className="qzk-field-lbl">Fit across</label>
      <Select
        aria-label="Fit across"
        options={SOURCES}
        value={s.source}
        onChange={(e) => s.setSource(e.target.value as GlobalSource)}
      />
      <div role="group" aria-label="Series" style={{ maxHeight: 140, overflowY: "auto", marginTop: 6 }}>
        {s.candidates.map((m) => {
          const key = memberKey(m);
          return (
            <label key={key} className="qzk-ds-meta" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="checkbox"
                aria-label={`Fit ${m.label}`}
                checked={s.picked.includes(key)}
                onChange={() => s.togglePick(key)}
              />
              {m.label}
              {catalog.length > 0 && s.picked.includes(key) && (
                <Select
                  aria-label={`Model for ${m.label}`}
                  title="Fit this series with its own model; share parameters below"
                  options={modelOptions}
                  value={s.memberModels[key] ?? ""}
                  onChange={(e) => s.setMemberModel(key, e.target.value)}
                />
              )}
            </label>
          );
        })}
      </div>
      <FitRangeOverrides
        members={s.candidates.filter((m) => s.picked.includes(memberKey(m)))}
        sheetRows={(m) => datasets.find((d) => d.id === m.datasetId)?.data.time.length ?? 0}
        overrides={s.overrides}
        onChange={s.setOverride}
        shared={`${fitRangeText(s.sharedX || s.sharedRows ? { range: s.sharedX, rowRange: s.sharedRows } : null) ?? "all data"}${s.sharedRows && s.source === "datasets" ? " of each worksheet" : ""}`}
      />
      {s.missing.length > 0 && (
        <div className="qzk-ds-meta" style={{ marginTop: 4, color: "var(--text-faint)" }}>
          Without these columns: {s.missing.join(", ")}
        </div>
      )}

      <div className="qzk-ds-meta" style={{ display: "flex", gap: 6, marginTop: 8, color: "var(--text-faint)" }}>
        <span style={{ flex: 1 }}>parameter</span>
        <span style={{ width: 44 }} title="Tick to fit one value across all series; every series' model must have the parameter">shared</span>
        <span style={{ width: 64 }}>start</span>
        <span style={{ width: 64 }}>min</span>
        <span style={{ width: 64 }}>max</span>
        <span style={{ width: 36 }} title="Tick to hold a parameter at its start value (the model default when blank) instead of fitting it">hold</span>
      </div>
      {s.rows.map((row, i) => (
        <div key={row.name} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
          <span style={{ flex: 1 }} title={row.name}>
            {row.name}
          </span>
          <input
            type="checkbox"
            style={{ width: 44 }}
            checked={s.shared[i] ?? false}
            aria-label={`Share ${row.name} across all series`}
            title="Fit one value of this parameter for every series"
            onChange={(e) => s.setShared(i, e.target.checked)}
          />
          <NumberField
            value={row.start}
            width={64}
            placeholder={row.fixed ? "default" : "auto"}
            title="Starting value for every series; leave unchanged to guess per series (a held parameter takes the model default)"
            onChange={(v) => s.setRow(i, { start: v })}
          />
          <NumberField value={row.min} width={64} placeholder="−∞" title="Lower bound; blank is unbounded" onChange={(v) => s.setRow(i, { min: v })} />
          <NumberField value={row.max} width={64} placeholder="∞" title="Upper bound; blank is unbounded" onChange={(v) => s.setRow(i, { max: v })} />
          <input
            type="checkbox"
            style={{ width: 36 }}
            checked={row.fixed}
            aria-label={`Hold ${row.name} fixed`}
            title="Hold this parameter at its start value instead of fitting it"
            onChange={(e) => s.setRow(i, { fixed: e.target.checked })}
          />
        </div>
      ))}

      <GlobalWeightingRow w={s.weighting} weighted={s.weighting.preview.startsWith("Weighted")} />
      <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center" }}>
        <Button
          variant="primary"
          size="sm"
          disabled={s.busy} disabledReason={s.busy && "Still working; wait for it to finish."}
          title="Fit the model to every picked series at once"
          onClick={() => void s.run()}
        >
          {s.busy ? "Fitting…" : "Fit globally"}
        </Button>
        <Button
          size="sm"
          disabled={s.busy}
          title="F-test: does one shared value of the ticked parameters (all when none ticked) fit every series, or does each need its own?"
          onClick={() => void s.run("compare")}
        >
          Compare datasets
        </Button>
        {s.busy && (
          <Button size="sm" variant="ghost" onClick={() => void s.cancel()}>
            Cancel
          </Button>
        )}
      </div>
      {s.busy && (
        <WorkbenchProgress label="Global fit progress" progress={{ fraction: s.progressFraction, message: s.progress }} />
      )}
      <WorkbenchMessage refusal={s.refusal ? s.error : null} error={s.refusal ? null : s.error} />
      <div ref={resultsRef}>
        <DatasetCompareResult comparison={s.comparison} />
        <GlobalFitResults s={s} />
      </div>
    </div>
  );
}
