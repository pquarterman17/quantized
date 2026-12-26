import { useState } from "react";

import { querySqlite } from "../../../lib/api";
import { useSqliteQueryDialog } from "../../../store/sqliteQueryDialog";
import { nextDatasetId, useApp } from "../../../store/useApp";
import ToolWindow from "../../overlays/ToolWindow";
import { NumberField } from "../../primitives/NumberField";
import { Button } from "../../primitives";
import { EXTENSION } from "../../../lib/nameTail";

/** Loaded lazily on first open and then KEPT MOUNTED while closed, the same
 *  `useKeepMountedAfterOpen` + self-hide shape as SplitDatasetDialog. Mounting
 *  only while open (as the #261 lazy split first did) throws away a half-typed
 *  query every time the dialog is dismissed; staying mounted preserves the
 *  draft exactly as the pre-#261 eager mount did, at no startup cost. The
 *  window listener lives in the store, so nothing here needs to be mounted to
 *  hear the Data command. */
export default function SqliteQueryDialog() {
  const open = useSqliteQueryDialog((s) => s.open);
  const close = useSqliteQueryDialog((s) => s.close);
  const [path, setPath] = useState("");
  const [query, setQuery] = useState("SELECT * FROM measurements LIMIT 1000");
  const [xColumn, setXColumn] = useState("");
  const [maxRows, setMaxRows] = useState(100_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addDataset = useApp((s) => s.addDataset);
  const setStatus = useApp((s) => s.setStatus);

  if (!open) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await querySqlite({
        path: path.trim(),
        query: query.trim(),
        ...(xColumn.trim() ? { x_column: xColumn.trim() } : {}),
        max_rows: maxRows,
      });
      const base = path.split(/[\\/]/).pop()?.replace(EXTENSION, "") || "SQLite query";
      addDataset({ id: nextDatasetId(), name: `${base} (query)`, data, importedAt: new Date().toISOString() });
      setStatus(`loaded ${data.time.length} rows from SQLite`);
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "SQLite query failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolWindow id="sqlite-query" title="SQLite query" width={520} onClose={close}>
      <div style={{ display: "grid", gap: 8, padding: 10 }}>
        <label className="qzk-field-lbl" htmlFor="sqlite-path">Database file path</label>
        <input id="sqlite-path" className="qz-input" value={path} onChange={(event) => setPath(event.target.value)} placeholder="C:\\data\\measurements.sqlite" />
        <label className="qzk-field-lbl" htmlFor="sqlite-sql">SELECT or WITH query</label>
        <textarea id="sqlite-sql" className="qz-input" rows={7} value={query} onChange={(event) => setQuery(event.target.value)} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <label className="qzk-field-lbl" htmlFor="sqlite-x">X column</label>
          <input id="sqlite-x" className="qz-input" value={xColumn} onChange={(event) => setXColumn(event.target.value)} placeholder="blank = row number" style={{ width: 180 }} />
          <label className="qzk-field-lbl">Maximum rows</label>
          <NumberField aria-label="Maximum rows" value={String(maxRows)} width={90} onChange={(value) => setMaxRows(Math.max(1, Math.min(1_000_000, Number(value) || 1)))} />
        </div>
        <div className="qz-hint">Read-only, SELECT/CTE only, 5-second timeout, path limited to allowed roots; the database is never modified.</div>
        {error && <div role="alert" style={{ color: "var(--danger)" }}>{error}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={busy || !path.trim() || !query.trim()} disabledReason={busy ? "Still working; wait for it to finish." : !path.trim() ? "Choose a database file." : !query.trim() && "Write a query."} onClick={() => void run()}>{busy ? "Running…" : "Run query"}</Button>
        </div>
      </div>
    </ToolWindow>
  );
}
