// The fits an imported Origin project saved on this worksheet: Origin's function name,
// its fitted parameters, and "Open in Curve Fit" where the library has that function
// (same parameters, registry order). A function the library lacks is named, not guessed.
// Lazy: loaded only when a worksheet carries `origin_fit_sessions`.

import { readFitSessions } from "../../lib/originFitSessions";
import { openOriginFitInCurveFit } from "../../store/originFitOpen";
import { Button } from "../primitives";

export default function OriginFitSessions({ datasetId, meta }: { datasetId: string; meta: Record<string, unknown> }) {
  const sessions = readFitSessions(meta);
  if (sessions.length === 0) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: "var(--font-size-sm)", color: "var(--text-faint)", marginBottom: 2 }}>
        Fits saved in the Origin project
      </div>
      {sessions.map((s, i) => (
        <div className="qz-provenance-row" key={i} style={{ fontSize: "var(--font-size-sm)" }}>
          <div>
            <b>{s.function}</b>
            {s.model && s.model !== s.function ? ` (library: ${s.model})` : ""}
          </div>
          <div style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums", color: "var(--text-dim)", wordBreak: "break-word" }}>
            {s.params.map((p) => `${p.name} = ${p.value}`).join(", ")}
          </div>
          {s.model ? (
            <Button size="sm" onClick={() => openOriginFitInCurveFit(datasetId, s)}>
              Open in Curve Fit
            </Button>
          ) : (
            <div style={{ color: "var(--text-faint)" }}>{s.refusal}</div>
          )}
        </div>
      ))}
    </div>
  );
}
