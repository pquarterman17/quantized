// Reflectometry workspace: the sample strip under the SLD plot. The stack at its true depth, on the plot's own axis: the
// plot reports its frame (plot area and shown range) and every segment is placed from it, so the strip lines up with the axis
// at any width and zoom. A name is written only where it fits, otherwise it is the hover text; a sliver keeps a hit area of
// at least 8 px. Click selects a layer (and so in the plot and the table); one tab stop, arrow keys move between layers.
// A superlattice shows every repeat and one bracket "×N". A second thin strip draws the second stack.

import { useRef, type CSSProperties, type KeyboardEvent } from "react";

import type { PlotFrame } from "../SmallUPlot";
import { bracketRects, neighbourLayer, stripRects, type Strip, type StripRect } from "./reflWsStrip";
import "./reflWsStrip.css";

function Row({ strip, frame, selectedId, onSelect, thin, label }: { strip: Strip; frame: PlotFrame; selectedId: string | null; onSelect: (id: string) => void; thin?: boolean; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const rects = stripRects(strip, frame);
  const brackets = bracketRects(strip, frame);
  const focusable = rects.some((r) => r.layer.layerId === selectedId) ? selectedId : (rects.find((r) => r.layer.kind === "film") ?? rects[0])?.layer.layerId;
  const key = (e: KeyboardEvent, r: StripRect) => {
    const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (by) {
      e.preventDefault();
      const next = neighbourLayer(strip, r.layer.layerId, by);
      if (next) {
        onSelect(next);
        requestAnimationFrame(() => host.current?.querySelector<HTMLElement>(`[data-layer-id="${next}"]`)?.focus());
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(r.layer.layerId);
    }
  };
  const depth = (r: StripRect): string => (r.layer.kind === "film" ? `${Number((r.layer.to - r.layer.from).toPrecision(4))} Å thick` : r.layer.kind === "substrate" ? "substrate" : "ambient");
  return (
    <div ref={host} className={`qzk-wss-row${thin ? " qzk-wss-thin" : ""}`} role="group" aria-label={label}>
      {brackets.length > 0 && (
        <div className="qzk-wss-brackets" aria-hidden>
          {brackets.map((b) => (
            <span key={b.key} className="qzk-wss-bracket" style={{ left: b.x, width: b.w }}>
              {b.w > 34 && <span className="qzk-wss-count">×{b.count}</span>}
            </span>
          ))}
        </div>
      )}
      <div className="qzk-wss-bar">
        {rects.map((r) => {
          const sel = r.layer.layerId === selectedId;
          const name = `${r.layer.name}, ${depth(r)}${r.layer.repeat ? `, repeat ${r.layer.repeat.index + 1} of ${r.layer.repeat.of}` : ""}`;
          return (
            <button
              key={r.layer.key}
              type="button"
              data-layer-id={r.layer.layerId}
              data-testid="ws-strip-layer"
              className={`qzk-wss-hit${sel ? " qzk-wss-sel" : ""}`}
              style={{ left: r.hitX, width: r.hitW }}
              tabIndex={r.layer.layerId === focusable ? 0 : -1}
              aria-pressed={sel}
              aria-label={name}
              title={name}
              onClick={() => onSelect(r.layer.layerId)}
              onKeyDown={(e) => key(e, r)}
            >
              <span
                className={`qzk-wss-seg qzk-wss-k-${r.layer.kind}`}
                style={{ left: r.x - r.hitX, width: Math.max(1, r.w), ...(r.layer.series ? ({ "--qzk-layer": `var(--series-${r.layer.series})` } as CSSProperties) : {}) }}
              >
                {r.named && <span className="qzk-wss-name">{r.layer.name}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SampleStrip({ strip, second, frame, selectedId, onSelect }: { strip: Strip; second: Strip | null; frame: PlotFrame | null; selectedId: string | null; onSelect: (id: string) => void }) {
  if (!frame || strip.layers.length === 0) return null;
  return (
    <div className="qzk-wss" data-testid="ws-strip" aria-label="Sample, drawn at true depth">
      <Row strip={strip} frame={frame} selectedId={selectedId} onSelect={onSelect} label="Sample strip" />
      {second ? <Row strip={second} frame={frame} selectedId={selectedId} onSelect={onSelect} thin label="Second stack strip" /> : <div className="qzk-wss-reserve" aria-hidden />}
    </div>
  );
}
