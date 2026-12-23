// The fits an imported Origin project saved on this worksheet: Origin's function name,
// its fitted parameters, and "Open in Curve Fit" where the library has that function
// (same parameters, registry order). A function the library lacks is named, not guessed.
// Lazy: loaded only when a worksheet carries `origin_fit_sessions`.

import { fitSourceChanged, readFitSessions, type OriginFitSession } from "../../lib/originFitSessions";
import { openOriginFitInCurveFit } from "../../store/originFitOpen";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives";

/** What the fit used beyond the two columns, in one line each. */
function settings(s: OriginFitSession, meta: Record<string, unknown>): string[] {
  if (s.yChannel === undefined) return [];
  const names = Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]) : [];
  const out = [s.yColumn && s.xColumn ? `${s.yColumn} against ${s.xColumn}` : ""];
  if (s.rows) out.push(`Rows ${s.rows[0] + 1} to ${s.rows[1] + 1}`);
  if (s.weightChannel !== undefined) out.push(`Weighted by ${String(names[s.weightChannel] ?? "the error column")}`);
  if (s.maskedRows?.length) {
    out.push(`Masked in Origin: rows ${s.maskedRows.map((r) => r + 1).join(", ")}. Opening excludes them.`);
  }
  return out.filter(Boolean);
}

export default function OriginFitSessions({ datasetId, meta }: { datasetId: string; meta: Record<string, unknown> }) {
  const data = useApp((state) => state.datasets.find((d) => d.id === datasetId)?.data);
  const sessions = readFitSessions(meta);
  if (sessions.length === 0) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: "var(--font-size-sm)", color: "var(--text-faint)", marginBottom: 2 }}>
        Fits saved in the Origin project
      </div>
      {sessions.map((s, i) => {
        const changed = data ? fitSourceChanged(s, data) : null;
        const open = s.model && s.yChannel !== undefined && !changed;
        return (
          <div className="qz-provenance-row" key={i} style={{ fontSize: "var(--font-size-sm)" }}>
            <div>
              <b>{s.function}</b>
              {s.model && s.model !== s.function ? ` (library: ${s.model})` : ""}
            </div>
            <div style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums", color: "var(--text-dim)", wordBreak: "break-word" }}>
              {s.params.map((p) => `${p.name} = ${p.value}`).join(", ")}
            </div>
            {settings(s, meta).map((line) => (
              <div key={line} style={{ color: "var(--text-dim)" }}>{line}</div>
            ))}
            {[s.unresolved, s.note, s.refusal, changed].map((why) => why && (
              <div key={why} style={{ color: "var(--text-faint)" }}>{why}</div>
            ))}
            {open && (
              <Button size="sm" onClick={() => openOriginFitInCurveFit(datasetId, s)}>
                {s.unresolved ? "Use this worksheet" : "Open in Curve Fit"}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
