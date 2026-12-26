// The Library's "Results log" group (lib/projectNotes.ts): the analyses run in this project, newest last, one row each with its
// time, what was run, on which data and its numbers. Text only: written once when a result was committed and never rewritten.
// The imported Origin log (read-only, `metadata.origin_results_log`) comes FIRST, collapsed and marked, then a rule, then this
// project's own lines. "Open result" shows only while the saved result still exists. Copy, Export as text and Clear sit in the head.
// LAZY: mounts when the log has a line or the project holds Origin books.

import { useState } from "react";

import { saveBlob } from "../../lib/download";
import { copyText } from "../../lib/clipboard";
import { nodeLog } from "../../lib/glyphs";
import { logTime, resultsLogAsText } from "../../lib/resultsLogText";
import { runLazy } from "../../lib/runLazy";
import { useApp } from "../../store/useApp";
import { askConfirm } from "../overlays/ConfirmDialog";
import { Button } from "../primitives";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../lib/glyphPaths";

/** The distinct imported Origin logs (the same text on several books of one project shows once), as [first book's name, text]. */
function importedLogs(datasets: readonly { name: string; data: { metadata?: unknown } }[]): [string, string][] {
  const seen = new Set<string>();
  const out: [string, string][] = [];
  for (const d of datasets) {
    const text = (d.data.metadata as Record<string, unknown> | undefined)?.origin_results_log;
    if (typeof text === "string" && text.trim() && !seen.has(text)) { seen.add(text); out.push([d.name, text]); }
  }
  return out;
}

export default function ResultsLogSection() {
  const log = useApp((s) => s.resultsLog);
  const results = useApp((s) => s.analysisResults);
  const datasets = useApp((s) => s.datasets);
  const setStatus = useApp((s) => s.setStatus);
  const [collapsed, setCollapsed] = useState(true);
  const imported = importedLogs(datasets);
  if (log.length === 0 && imported.length === 0) return null;
  const alive = new Set(results.map((r) => r.id));

  const copy = async (): Promise<void> => setStatus((await copyText(resultsLogAsText(log))) ? "copied the results log" : "clipboard unavailable: use Export as text", "ok");
  const exportText = (): void => { saveBlob(new Blob([resultsLogAsText(log)], { type: "text/plain" }), "results-log.txt"); };
  const clear = async (): Promise<void> => {
    if (await askConfirm("Clear results log", `Remove all ${log.length} lines of the log? The results themselves stay. This cannot be undone.`, "Clear", true)) {
      void runLazy("Loading notes…", () => import("../../store/projectNotesRun")).then((m) => m.clearResultsLog());
    }
  };

  return (
    <div className="qzk-lib-group" data-testid="results-log-group">
      <button className="qzk-group-head" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>
        <span className="qzk-group-caret">{collapsed ? <Icon d={CHEVRON_RIGHT} /> : <Icon d={CHEVRON_DOWN} />}</span>
        <span className="qz-icon-glyph" aria-hidden="true">{nodeLog}</span>
        <span className="qzk-group-name">Results log</span>
        <span className="qzk-group-count">{log.length}</span>
      </button>
      {!collapsed && (
        <div style={{ padding: "2px 10px" }}>
          {imported.map(([book, text]) => (
            <details key={book} className="qzk-fig-meta">
              <summary>Imported from Origin (read-only): {book}</summary>
              <pre style={{ whiteSpace: "pre-wrap", maxHeight: 180, overflow: "auto", margin: "4px 0" }}>{text}</pre>
            </details>
          ))}
          {imported.length > 0 && <hr style={{ border: 0, borderTop: "1px solid var(--border, currentColor)", opacity: 0.3 }} />}
          <div className="qzk-fig-meta" style={{ fontWeight: 600 }}>Run in this project</div>
          {log.length === 0 && <div className="qzk-fig-meta">Nothing yet. A line is added when an analysis result is saved.</div>}
          {log.map((e) => (
            <div key={e.id} className="qzk-fig-item" data-log-id={e.id} style={{ display: "block" }}>
              <div><span className="qzk-fig-meta">{logTime(e.at)}</span> <span className="qzk-fig-name">{e.what}</span></div>
              {e.data && <div className="qzk-fig-meta">on {e.data}</div>}
              {e.summary && <div className="qzk-fig-meta">{e.summary}</div>}
              {e.resultId && alive.has(e.resultId) && (
                <Button onClick={() => useApp.setState({ openAnalysisResultId: e.resultId })}>Open result</Button>
              )}
            </div>
          ))}
          {log.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
              <Button onClick={() => void copy()}>Copy</Button>
              <Button onClick={exportText}>Export as text</Button>
              <Button variant="danger" onClick={() => void clear()}>Clear</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
