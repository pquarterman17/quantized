// The type-in-place text box (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): stands exactly over the text it edits, in the
// text's own font, with the whole text selected. Enter, or a click anywhere else, commits it as ONE undo step; Escape cancels;
// Shift+Enter breaks a line where the object holds several. A small "More…" button floats beside it: it commits the typed text,
// then opens the object's full popup. Lazy: AppOverlays mounts it only while `store/inPlaceText` holds a spec.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";

import { editorFrame, lineCount } from "../../lib/inPlaceText";
import { closeInPlaceText, useInPlaceText, type InPlaceSpec } from "../../store/inPlaceText";

export default function InPlaceTextEditor() {
  const spec = useInPlaceText((s) => s.spec);
  return spec ? <Box key={spec.label + spec.box.left + spec.box.top} spec={spec} /> : null;
}

function Box({ spec }: { spec: InPlaceSpec }) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const done = useRef(false);
  const lines = spec.multiline ? lineCount(spec.text) : 1;
  const frame = editorFrame(spec.box, spec.align ?? "left", window.innerWidth, window.innerHeight, lines);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select(); // the whole text selected, the caret at its end
  }, []);
  // The object this box stands on moved or the window changed: what was typed is kept, as a click away keeps it.
  useEffect(() => {
    const away = () => finish(true);
    window.addEventListener("resize", away);
    return () => window.removeEventListener("resize", away);
  });

  const finish = (keep: boolean, then?: () => void) => {
    if (done.current) return;
    done.current = true;
    const typed = ref.current?.value ?? spec.text;
    closeInPlaceText();
    if (keep && typed !== spec.text) spec.onCommit(typed);
    then?.();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation(); // never reaches a global shortcut (Delete, Ctrl+Z, a tool key)
    if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    } else if (e.key === "Enter" && !(spec.multiline && e.shiftKey)) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true);
    }
  };

  const f = spec.font;
  const fieldStyle: CSSProperties = {
    position: "fixed",
    left: frame.left,
    top: frame.top,
    width: frame.width,
    height: frame.height,
    boxSizing: "border-box",
    zIndex: 60,
    margin: 0,
    padding: "0 6px",
    font: "inherit",
    fontFamily: f?.family ?? "var(--font-ui)",
    fontSize: f?.size ?? 12,
    fontWeight: f?.weight ?? 400,
    fontStyle: f?.italic ? "italic" : "normal",
    color: f?.color ?? "var(--text)",
    background: "var(--panel, var(--bg))",
    border: "1px solid var(--accent)",
    borderRadius: 3,
    outline: "none",
    textAlign: spec.align === "center" ? "center" : "left",
    lineHeight: spec.multiline ? 1.3 : `${frame.height - 2}px`,
    resize: "none",
    overflow: "hidden",
  };
  const common = {
    ref,
    "aria-label": spec.label,
    "data-testid": "inplace-text-input",
    defaultValue: spec.text,
    spellCheck: false,
    style: fieldStyle,
    onKeyDown,
    onBlur: () => finish(true),
  };
  // Beside the box: to its right, or to its left when the viewport ends there.
  const moreLeft = frame.left + frame.width + 4 + 64 <= window.innerWidth ? frame.left + frame.width + 4 : Math.max(4, frame.left - 64 - 4);
  return (
    <>
      {spec.multiline ? <textarea {...common} rows={lines} /> : <input {...common} type="text" />}
      {spec.onMore && (
        <button
          type="button"
          className="qz-btn qz-sm"
          data-testid="inplace-text-more"
          title="Commit and open every option for this object"
          style={{ position: "fixed", left: moreLeft, top: frame.top, height: frame.height, zIndex: 60 }}
          onMouseDown={(e) => e.preventDefault()} // the text box keeps its focus: a blur here would commit first and lose the click
          onClick={() => finish(true, spec.onMore)}
        >
          More…
        </button>
      )}
    </>
  );
}
