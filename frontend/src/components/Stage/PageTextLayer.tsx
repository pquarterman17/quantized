// The stage's page-level text layer (F-368): the "(a)" labels Origin pins to the PAGE, drawn over the spatial panels, not
// inside any panel's canvas. Each sits at `lib/pageLabels.pageLabelXY` of its own panel's frame (`frames`, in host pixels,
// from `placeFramedPanels`), so it stays beside its panel in every fit mode and after a resize. A label can be selected
// (click), moved (drag), edited (double-click or Enter) and deleted (Delete), each one undo step (`lib/pageLabelEdit`).
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { editPageLabel } from "../../lib/pageLabelEdit";
import { pageLabelXY, type FrameRect, type PageLabel } from "../../lib/panelLayout";
import type { SpatialPanel } from "../../lib/multipanel";

interface Props {
  panels: readonly Pick<SpatialPanel, "pageLabels">[];
  frames: readonly FrameRect[];
  inkColor: string;
  fontSize: number;
}

const keyOf = (l: PageLabel) => `${l.figureId}:${l.index}`;

export default function PageTextLayer({ panels, frames, inkColor, fontSize }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const dropped = useRef(false); // Escape: the blur that follows must not keep the text
  const [drag, setDrag] = useState<{ key: string; x0: number; y0: number; dx: number; dy: number } | null>(null);

  const commitDrag = (l: PageLabel, frame: FrameRect, d: { dx: number; dy: number }) => {
    if (Math.hypot(d.dx, d.dy) < 3 || frame.width <= 0 || frame.height <= 0) return;
    editPageLabel(l.figureId, l.index, { u: l.u + d.dx / frame.width, v: l.v + d.dy / frame.height });
  };
  const onKey = (e: KeyboardEvent, l: PageLabel) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation(); // never reaches the app's own Delete (the active dataset)
      editPageLabel(l.figureId, l.index, null);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      setEditing(keyOf(l));
    }
  };

  return (
    <>
      {panels.flatMap((panel, i) => {
        const frame = frames[i];
        if (!frame || !panel.pageLabels?.length) return [];
        return panel.pageLabels.map((l) => {
          const key = keyOf(l);
          const { x, y } = pageLabelXY(frame, l);
          const moving = drag?.key === key ? drag : null;
          const style: CSSProperties = {
            position: "absolute",
            left: x + (moving?.dx ?? 0),
            top: y + (moving?.dy ?? 0),
            color: inkColor,
            fontSize,
            lineHeight: 1.3,
            whiteSpace: "pre",
            pointerEvents: "auto",
            cursor: "default",
            zIndex: 3,
            outline: picked === key ? "1px dashed var(--accent)" : "none",
            outlineOffset: 2,
            userSelect: "none",
          };
          if (editing === key) {
            return (
              <input
                key={key}
                autoFocus
                aria-label="Page label text"
                className="qz-input"
                defaultValue={l.text}
                style={{ ...style, width: Math.max(48, l.text.length * fontSize), userSelect: "text" }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key !== "Enter" && e.key !== "Escape") return;
                  dropped.current = e.key === "Escape";
                  e.currentTarget.blur(); // one way out: the blur below keeps the text or drops it
                }}
                onBlur={(e) => {
                  const text = e.currentTarget.value;
                  if (!dropped.current && text.trim()) editPageLabel(l.figureId, l.index, { text });
                  dropped.current = false;
                  setEditing(null);
                }}
              />
            );
          }
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`Page label ${l.text}`}
              data-page-label={key}
              style={style}
              onClick={() => setPicked(key)}
              onFocus={() => setPicked(key)}
              onBlur={() => setPicked((p) => (p === key ? null : p))}
              onDoubleClick={() => setEditing(key)}
              onKeyDown={(e) => onKey(e, l)}
              onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setPicked(key);
                setDrag({ key, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 });
              }}
              onPointerMove={(e) => {
                setDrag((d) => (d && d.key === key ? { ...d, dx: e.clientX - d.x0, dy: e.clientY - d.y0 } : d));
              }}
              onPointerUp={() => {
                if (drag?.key === key) commitDrag(l, frame, drag);
                setDrag(null);
              }}
            >
              {l.text}
            </div>
          );
        });
      })}
    </>
  );
}
