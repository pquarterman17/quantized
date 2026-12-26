// Help > Sample data: a few ready-made graphs, each with its worksheet,
// opened with one click through store/learningSamples.ts (the app's own
// actions, one undo step). Data is generated, nothing is downloaded.

import { useState } from "react";

import { loadFirstRunExample } from "../../../store/firstRunExample";
import { SAMPLES, openSample } from "../../../store/learningSamples";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";
import LearningModal from "./LearningModal";
import SampleThumb from "./SampleThumb";

export default function SampleGallery({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const empty = useApp((s) => s.datasets.length === 0);
  const open = async (id: string) => {
    setBusy(id);
    setError(null);
    const r = await openSample(id);
    setBusy(null);
    if (r.ok) onClose();
    else setError(r.reason);
  };
  return (
    <LearningModal title="Sample data" onClose={onClose} wide>
      <p className="qzk-helptext">Each sample opens as a new worksheet with its graph. Edit and export them like your own data; Edit ▸ Undo removes the sample.</p>
      <ul aria-label="Samples" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 8 }}>
        {SAMPLES.map((s) => (
          <li key={s.id} className="qzk-sample-card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 4 }}>
            <SampleThumb sample={s} />
            <strong>{s.title}</strong>
            <span className="qzk-helptext">{s.blurb}</span>
            <span className="qzk-helptext">{s.how}</span>
            <Button aria-label={`Open ${s.title}`} disabled={busy !== null} onClick={() => void open(s.id)}>{busy === s.id ? "Opening…" : "Open"}</Button>
          </li>
        ))}
      </ul>
      {empty && (
        <div role="group" aria-label="Quick examples" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 10 }}>
          <span className="qzk-helptext">Quick examples:</span>
          {([["line", "Plot a curve"], ["grouped", "Compare groups"], ["map", "Inspect a map"]] as const).map(([kind, label]) => (
            <Button key={kind} size="sm" onClick={() => (loadFirstRunExample(kind), onClose())}>{label}</Button>
          ))}
        </div>
      )}
      {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
    </LearningModal>
  );
}
