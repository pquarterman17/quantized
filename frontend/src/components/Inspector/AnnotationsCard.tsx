// Inspector card: text annotations pinned at data coordinates (label a peak, a
// transition, a feature…). Enter X, Y, and text; the label renders via the uPlot
// annotationPlugin as a dot + text. Annotations are global to the Stage (like
// reference lines). Size (MAIN #18) is also settable here — the same field
// the pointer tool's corner-handle drag / object-menu Size +/- write.
//
// GUI_INTERACTION #3 sub-item 4: the X/Y fields on an EXISTING annotation
// (below) are the non-mouse path for "move this annotation" — until this
// landed, repositioning one after creation was drag-only. Typing an exact
// coordinate is a strictly more precise substitute for a nudge, not just a
// menu-parity checkbox.

import { useRef, useState } from "react";

import { absorbStrayDeleteOnContainer, removeRowSafely } from "../../lib/focusGuard";
import { hasMarkup } from "../../lib/richtext";
import { clampAnnotationSize } from "../../lib/uplotOverlays";
import { useApp } from "../../store/useApp";
import { IconButton } from "../primitives/IconButton";
import { NumberField } from "../primitives/NumberField";
import { Button, RichText } from "../primitives";
import Card from "../primitives/Card";
import Icon from "../primitives/Icon";
import { TRASH } from "../../lib/glyphPathsPanels";

/** A number field with a visible caption (UX8-I: bare `0 / 0 / 14` boxes gave no
 *  hint which was X, Y or the size). The field keeps its own aria-label. */
function Captioned({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 1 }}>
      <span className="qzk-field-lbl" style={{ margin: 0 }} aria-hidden="true">{caption}</span>
      {children}
    </span>
  );
}

export default function AnnotationsCard() {
  const annotations = useApp((s) => s.annotations);
  const addAnnotation = useApp((s) => s.addAnnotation);
  const removeAnnotation = useApp((s) => s.removeAnnotation);
  const updateAnnotation = useApp((s) => s.updateAnnotation);
  const [x, setX] = useState("0");
  const [y, setY] = useState("0");
  const [text, setText] = useState("");
  // Focus-safety anchor (lib/focusGuard) — the per-annotation ✕ below
  // unmounts its own row; without this, focus falls to <body> and a
  // follow-up Delete keystroke deletes the ACTIVE DATASET instead.
  const containerRef = useRef<HTMLDivElement>(null);

  const add = () => {
    const xv = Number(x);
    const yv = Number(y);
    if (Number.isFinite(xv) && Number.isFinite(yv) && text.trim()) {
      addAnnotation(xv, yv, text.trim());
      setText("");
    }
  };

  return (
    <Card title="Annotations" count={annotations.length || undefined} defaultOpen={false}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <Captioned caption="X">
          <NumberField value={x} width={56} placeholder="X" aria-label="New annotation X" onChange={setX} />
        </Captioned>
        <Captioned caption="Y">
          <NumberField value={y} width={56} placeholder="Y" aria-label="New annotation Y" onChange={setY} />
        </Captioned>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
        <input
          className="qz-input"
          value={text}
          placeholder="label text"
          aria-label="New annotation text"
          style={{ flex: 1 }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Button size="sm" onClick={add}>
          Add
        </Button>
      </div>
      {/* UX8-I: `T_{B}` stays literal without the dollar signs; say so, and preview it. */}
      {hasMarkup(text) ? (
        <div className="qzk-helptext" aria-live="polite" aria-label="Annotation preview">
          <RichText text={text} />
        </div>
      ) : (
        <div className="qzk-helptext">{"Use $…$ for sub/superscripts, e.g. $T_{B}$"}</div>
      )}

      {/* tabIndex=-1: an invisible, programmatic-only focus anchor — see
       *  lib/focusGuard's doc. Not a new Tab stop. onKeyDown absorbs a stray
       *  Delete/Backspace that lands here right after a removal, before it
       *  can bubble to useGlobalShortcuts' window listener. Each remove
       *  button absorbs a Delete aimed at itself the same way: a focused
       *  button is not an editing target either. */}
      <div ref={containerRef} tabIndex={-1} onKeyDown={absorbStrayDeleteOnContainer}>
        {annotations.map((a, i) => (
          <div key={a.id} className="qz-meta-row" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span
              className="qz-k"
              style={{ overflow: "hidden", textOverflow: "ellipsis", display: "flex", justifyContent: "space-between" }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                <RichText text={a.text} />
              </span>
              {a.anchor === "page" && <span style={{ color: "var(--text-faint)" }}>page</span>}
            </span>
            {/* Editable X/Y (GUI_INTERACTION #3 sub-item 4) — the non-mouse path
             *  for "move this annotation": typing an exact coordinate, in
             *  place of the read-only (x, y) text every prior version showed. */}
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <Captioned caption="X">
              <NumberField
                value={String(a.x)}
                width={56}
                placeholder="X"
                aria-label={`Annotation ${i + 1} X`}
                onChange={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n) && v.trim()) updateAnnotation(a.id, { x: n });
                }}
              />
              </Captioned>
              <Captioned caption="Y">
              <NumberField
                value={String(a.y)}
                width={56}
                placeholder="Y"
                aria-label={`Annotation ${i + 1} Y`}
                onChange={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n) && v.trim()) updateAnnotation(a.id, { y: n });
                }}
              />
              </Captioned>
              <Captioned caption="Size (px)">
              <NumberField
                value={String(a.size ?? "")}
                width={40}
                presets="font"
                placeholder="px"
                aria-label={`Annotation ${i + 1} size`}
                onChange={(v) => {
                  const n = Number(v);
                  if (Number.isFinite(n) && v.trim()) updateAnnotation(a.id, { size: clampAnnotationSize(n) });
                }}
              />
              </Captioned>
              <IconButton
                label={`Remove annotation ${i + 1}`}
                description="Remove"
                onClick={() => removeRowSafely(containerRef.current, () => removeAnnotation(a.id, true))}
                onKeyDown={absorbStrayDeleteOnContainer}
              >
                <Icon d={TRASH} />
              </IconButton>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
