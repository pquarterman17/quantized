// The type-in-place text box (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): stands exactly over the text it edits, in the
// text's own font, with the whole text selected. Enter, or a click anywhere else, commits it as ONE undo step; Escape cancels;
// Shift+Enter breaks a line where the object holds several. The box grows with its text, wrapping at the plot window's width. A small "More…" button floats beside it: it commits the typed text,
// then opens the object's full popup. Lazy: AppOverlays mounts it only while `store/inPlaceText` holds a spec.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { focusedDoc } from "../../lib/focusedDoc";
import { settleFocus } from "../../lib/focusReturn";
import { editorFrame, moreFrame } from "../../lib/inPlaceText";
import { isHtml, listen } from "../../lib/ownDocument";
import { closeInPlaceText, useInPlaceText, type InPlaceSpec } from "../../store/inPlaceText";
import { Button } from "../primitives/ButtonSelect";

const view = (doc: Document): Window => doc.defaultView ?? window;

/** The plot window the text is in (its stage), else the viewport: the box and its button never leave it. */
function windowOf(spec: InPlaceSpec, doc: Document): { left: number; top: number; width: number; height: number } {
  const [cx, cy] = spec.within ? [spec.within.x, spec.within.y] : [spec.box.left + spec.box.width / 2, spec.box.top + spec.box.height / 2];
  const at = typeof doc.elementFromPoint === "function" ? doc.elementFromPoint(cx, cy) : null;
  const host = at?.closest(".qzk-stage, .qzk-window");
  const r = host?.getBoundingClientRect();
  return r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : { left: 0, top: 0, width: view(doc).innerWidth, height: view(doc).innerHeight };
}

export default function InPlaceTextEditor() {
  const spec = useInPlaceText((s) => s.spec);
  return spec ? <Box key={spec.label + spec.box.left + spec.box.top} spec={spec} /> : null;
}

function Box({ spec }: { spec: InPlaceSpec }) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const done = useRef(false);
  const [doc] = useState(focusedDoc); // the plot may be in a desktop window of its own: the box opens over the text, in that window
  const [bounds] = useState(() => windowOf(spec, doc)); // read once, before the box itself stands there
  // What had the keyboard before the box took it (the graph the text is on): a key that closes the box gives it back.
  const [before] = useState(() => (isHtml(doc.activeElement) ? doc.activeElement : null));
  const [typed, setTyped] = useState(spec.text);
  const [need, setNeed] = useState({ width: 0, height: 0 }); // what the text itself takes
  const frame = editorFrame(spec.box, spec.align ?? "left", bounds, need);
  const base = editorFrame(spec.box, spec.align ?? "left", bounds).height;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select(); // the whole text selected, the caret at its end
  }, []);
  // Measure the text unwrapped for the width, then wrapped at that width for the height.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height, whiteSpace } = el.style;
    Object.assign(el.style, { width: "0px", height: "0px", whiteSpace: "pre" });
    const w = el.scrollWidth ? el.scrollWidth + 8 : 0;
    Object.assign(el.style, { width: `${editorFrame(spec.box, "left", bounds, { width: w, height: 0 }).width}px`, whiteSpace: "pre-wrap" });
    const h = el.scrollHeight ? el.scrollHeight + 2 : 0;
    Object.assign(el.style, { width, height, whiteSpace });
    setNeed((was) => (was.width === w && was.height === h ? was : { width: w, height: h }));
  }, [typed, bounds, spec.box]);
  // The object this box stands on moved or the window changed: what was typed is kept, as a click away keeps it.
  useEffect(() => {
    const away = () => finish(true);
    return listen(view(doc), "resize", away);
  });
  // A press elsewhere commits BEFORE it does anything: on another graph's window it brings that one to the front, and the blur that
  // follows would write the text there.
  useEffect(() => {
    const press = (e: Event) => {
      const t = e.target as Element | null;
      if (t !== ref.current && !t?.closest?.('[data-testid="inplace-text-more"]')) finish(true);
    };
    return listen(doc, "pointerdown", press, true);
  });

  const finish = (keep: boolean, then?: () => void) => {
    if (done.current) return;
    done.current = true;
    const value = ref.current?.value ?? spec.text;
    const text = spec.multiline ? value : value.replace(/[\r\n]+/g, " "); // a pasted break, in a one-line object
    closeInPlaceText();
    if (keep && text !== spec.text) spec.onCommit(text);
    then?.();
    spec.onDone?.();
  };
  /** Closed by a key, the box is gone with the keyboard still in it: back to the graph, never <body> (UX-022). A commit may
   *  already have moved focus (More… opens a dialog): then it stays there. */
  const finishByKey = (keep: boolean) => {
    finish(keep);
    const now = doc.activeElement;
    if (!now || now === doc.body || now === ref.current) settleFocus(before, doc);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation(); // never reaches a global shortcut (Delete, Ctrl+Z, a tool key)
    if (e.nativeEvent.isComposing || e.keyCode === 229) return; // an input method's Enter picks its candidate
    if (e.key === "Escape") {
      e.preventDefault();
      finishByKey(false);
    } else if (e.key === "Enter" && !(spec.multiline && e.shiftKey)) {
      e.preventDefault();
      finishByKey(true);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finishByKey(true);
    }
  };

  const f = spec.font;
  const line = Math.ceil((f?.size ?? 12) * 1.3);
  const fieldStyle: CSSProperties = {
    position: "fixed",
    left: frame.left,
    top: frame.top,
    width: frame.width,
    height: frame.height,
    boxSizing: "border-box",
    zIndex: 60,
    margin: 0,
    padding: `${base < 2 * line ? Math.max(0, Math.floor((base - 2 - line) / 2)) : 0}px 6px`, // one drawn line is centred
    font: "inherit",
    fontFamily: f?.family ?? "var(--font-ui)",
    fontSize: f?.size ?? 12,
    fontWeight: f?.weight ?? 400,
    fontStyle: f?.italic ? "italic" : "normal",
    color: f?.color ?? "var(--text)",
    background: "var(--surface-1)",
    border: "1px solid var(--accent)",
    borderRadius: 3,
    outline: "none",
    textAlign: spec.align === "center" ? "center" : "left",
    lineHeight: `${line}px`,
    resize: "none",
    overflow: "hidden auto",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  };
  const common = {
    ref,
    "aria-label": spec.label,
    "data-testid": "inplace-text-input",
    defaultValue: spec.text,
    spellCheck: false,
    style: fieldStyle,
    onKeyDown,
    onChange: (e: { target: { value: string } }) => setTyped(e.target.value),
    onBlur: () => finish(true),
  };
  // Beside the box, inside the plot's own window: right, else left, else under it.
  const more = moreFrame(frame, bounds, 64, base); // the button is one line high, however tall the box
  const cv = spec.cover ?? spec.box;
  const box = (
    <>
      <div aria-hidden="true" style={{ position: "fixed", left: cv.left - 2, top: cv.top - 2, width: cv.width + 4, height: cv.height + 4, zIndex: 59, background: "var(--axes-bg, var(--bg))", pointerEvents: "none" }} />
      <textarea {...common} rows={1} />
      {spec.onMore && (
        <Button
          type="button" size="sm"
          data-testid="inplace-text-more"
          title="Commit and open every option for this object"
          style={{ position: "fixed", left: more.left, top: more.top, height: base, zIndex: 60 }}
          onMouseDown={(e) => e.preventDefault()} // the text box keeps its focus: a blur here would commit first and lose the click
          onClick={() => finish(true, spec.onMore)}
        >
          More…
        </Button>
      )}
    </>
  );
  return doc === document ? box : createPortal(box, doc.body);
}
