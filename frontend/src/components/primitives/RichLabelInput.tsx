// Label editor input with rich-text support (GOTO #5): a plain text field
// plus an Ω symbol-palette button, a live preview line (rendered through the
// same RichText renderer the legend uses), and validate() feedback while the
// draft contains `$...$` markup. Commit-on-blur/Enter by default (the
// TitlesCard convention: typing isn't reformatted mid-edit); `live` commits
// every keystroke (the FigureBuilder convention). Escape reverts the draft.
//
// MAIN #17 — wrap-selection keyboard shortcuts (same insertion mechanics +
// caret-restore idiom as a palette click, so they commit the same way in
// both `live` and blur-commit mode): Ctrl/Cmd+I wraps the selection in
// italic, Ctrl+= / Ctrl+Shift+= wrap it in sub/superscript, Ctrl/Cmd+.
// opens the symbol palette from the keyboard. An empty selection inserts
// the empty token with the cursor placed inside the braces (unchanged
// palette-click behaviour, reused as-is).

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { hasMarkup } from "../../lib/richtext";
import { validateRichText } from "../../lib/richtextValidate";
import RichText from "./RichText";
import SymbolPalette, {
  insertLabelToken,
  ITALIC_ENTRY,
  SUBSCRIPT_ENTRY,
  SUPERSCRIPT_ENTRY,
  wrapLabelSelection,
  type PaletteEntry,
} from "./SymbolPalette";

interface RichLabelInputProps {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  /** id of the visible caption that names the field (a placeholder does not). */
  labelledBy?: string;
  /** The field's accessible name when no `labelledBy` caption is given -- it
   *  also names the Ω button ("Insert symbol into <name>"), so two rich label
   *  fields side by side never share one control name. Include the visible
   *  caption's words (a speech user says what they see). */
  name?: string;
  /** Commit on every keystroke (FigureBuilder) instead of blur/Enter. */
  live?: boolean;
  /** Teach the `$...$` syntax (UX8-I): while the draft has no markup yet, a
   *  one-line hint says how to type a sub/superscript. Off by default -- the
   *  Title/axis fields would carry it on every row. */
  hint?: boolean;
  /** The text the markup checks and the preview read when the draft carries more than math (span tags, `lib/richSpans.ts`). */
  plainOf?: (draft: string) => string;
  /** A text drawn with line breaks: Shift+Enter starts a line, Enter commits. A value that already holds a break gets this too. */
  multiline?: boolean;
  /** A toolbar after the Ω button; `wrap` rewrites the selection (colour, size, font, underline spans). */
  extra?: (wrap: (build: (v: string, start: number, end: number) => { value: string; cursor: number }) => void) => ReactNode;
}

const RICH_LABEL_HINT = "Use $…$ for sub/superscripts, e.g. $T_{B}$";

export default function RichLabelInput({ value, onCommit, placeholder, labelledBy, name, live = false, hint = false, plainOf, extra, multiline }: RichLabelInputProps) {
  const previewId = useId();
  const [draft, setDraft] = useState(value);
  const [palette, setPalette] = useState<{ x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const omegaRef = useRef<HTMLButtonElement>(null);

  // Mirror store -> field when it changes elsewhere (dataset switch / reset). Resynced during render, not in an
  // effect: a mount-time effect lands after the first commit and would overwrite what the user had already typed.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }

  const commit = (v: string): void => {
    if (v !== value) onCommit(v);
  };

  const update = (v: string): void => {
    setDraft(v);
    if (live) commit(v);
  };

  /** Shared apply + caret-restore idiom for both the palette (point-insert)
   *  and the keyboard shortcuts (wrap-or-insert): compute the new draft
   *  from the current selection, commit it (a deliberate edit, same as any
   *  palette insert — keeps the store in sync in blur-commit mode too),
   *  then restore focus + caret next frame. */
  const apply = (
    entry: PaletteEntry,
    build: (v: string, s: number, e: number, en: PaletteEntry) => { value: string; cursor: number },
  ): void => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const { value: next, cursor } = build(draft, start, end, entry);
    setDraft(next);
    commit(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(cursor, cursor);
    });
  };

  // An Origin escape (#17) wraps the selection; everything else inserts.
  const insert = (entry: PaletteEntry): void => apply(entry, entry.wrap ? wrapLabelSelection : insertLabelToken);

  const togglePalette = (): void => {
    if (palette) {
      setPalette(null);
      return;
    }
    const r = (omegaRef.current ?? inputRef.current)?.getBoundingClientRect();
    if (!r) return;
    setPalette({ x: r.left, y: r.bottom + 4 });
  };

  // A one-line <input> silently drops a break, so such a text is a textarea.
  const area = multiline || value.includes("\n") || draft.includes("\n");
  const Field = area ? "textarea" : "input";
  // As high as its text, wrapped lines included, at any width of the panel.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!area || !el) return;
    const size = (): void => {
      el.style.height = "auto";
      if (el.scrollHeight) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    size();
    if (typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        size();
      }
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [area, draft]);
  const plain = plainOf ? plainOf(draft) : draft;
  const check: { ok: boolean; error?: string } = hasMarkup(plain)
    ? validateRichText(plain)
    : { ok: true };

  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      {/* The span toolbar (colour, size, font, U) beside the input left a title field of ~90 px in the Axis dialog ("Wavelengt|");
          the input keeps at least 150 px and the buttons wrap to the next line instead. */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
        <Field
          ref={inputRef}
          className={area ? "qz-input qzk-textarea" : "qz-input"}
          rows={area ? 1 : undefined}
          style={{ flex: "1 1 150px", minWidth: 0, ...(area ? { resize: "none" as const, overflow: "hidden" } : {}) }}
          value={draft}
          placeholder={placeholder}
          aria-labelledby={labelledBy}
          aria-label={labelledBy ? undefined : name}
          // The preview line doubles as the validation message: linked so a
          // screen reader hears why the markup is rejected.
          aria-invalid={check.ok ? undefined : true}
          aria-describedby={hasMarkup(plain) ? previewId : undefined}
          onChange={(e) => update(e.target.value)}
          onBlur={() => {
            if (!live) commit(draft);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return; // an input method's Enter picks its candidate
            if (e.key === "Enter") {
              if (area && e.shiftKey) return void e.stopPropagation(); // the browser adds the line
              if (area) e.preventDefault();
              commit(draft);
              return;
            }
            if (e.key === "Escape") {
              setDraft(value);
              return;
            }
            if (e.altKey) return;
            // Ctrl/Cmd+I — italic wrap.
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "i") {
              e.preventDefault();
              apply(ITALIC_ENTRY, wrapLabelSelection);
              return;
            }
            // Ctrl+. / Cmd+. — open the symbol palette from the keyboard.
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === "Period" || e.key === ".")) {
              e.preventDefault();
              togglePalette();
              return;
            }
            // Ctrl+= subscript, Ctrl+Shift+= superscript — Ctrl ONLY (never
            // Cmd): Cmd+=/Cmd+Shift+= is the macOS/Safari browser zoom
            // accelerator, which JS preventDefault can't reliably suppress
            // there. `code` (the physical "=/+" key) is used rather than
            // `key` so Shift's US-layout remap of "=" to "+" doesn't affect
            // detection.
            if (e.ctrlKey && !e.metaKey && e.code === "Equal") {
              e.preventDefault();
              apply(e.shiftKey ? SUPERSCRIPT_ENTRY : SUBSCRIPT_ENTRY, wrapLabelSelection);
            }
          }}
        />
        <button
          ref={omegaRef}
          className="qz-icon-btn"
          title={
            'Insert symbol — Greek, sub/superscript, Å, ° ("$...$" math labels). ' +
            "Ctrl/Cmd+I italic · Ctrl+= subscript · Ctrl+Shift+= superscript · Ctrl+. this palette"
          }
          aria-label={name ? `Insert symbol into ${name}` : "Insert symbol"}
          onClick={togglePalette}
        >
          Ω
        </button>
        {extra?.((build) => apply(ITALIC_ENTRY, (v, s, e) => build(v, s, e)))}
      </div>
      {hint && !hasMarkup(draft) && <div className="qzk-helptext" style={{ marginTop: 2 }}>{RICH_LABEL_HINT}</div>}
      {hasMarkup(plain) && (
        <div
          id={previewId}
          style={{
            marginTop: 2,
            fontSize: "var(--font-size-sm)",
            color: check.ok ? "var(--text-dim)" : "var(--danger)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {check.ok ? <RichText text={plain} /> : `Invalid markup: ${check.error}`}
        </div>
      )}
      {palette && (
        <SymbolPalette
          x={palette.x}
          y={palette.y}
          onInsert={insert}
          onClose={() => setPalette(null)}
        />
      )}
    </div>
  );
}
