// File > Project properties: the project's own facts and its one free comment (lib/projectNotes.ts). Typing into the comment is one
// undo step per pause. The counts are read live from the store; nothing here changes a dataset.

import { useId, useRef } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { MAX_COMMENT_CHARS } from "../../../lib/projectNotes";
import { editProjectComment, endNoteEdit } from "../../../store/projectNotesRun";
import { useProjectProperties } from "../../../store/projectPropertiesDialog";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";
import { useDialogFocus } from "../../overlays/useDialogFocus";
import { DialogSurface } from "../../overlays/DialogSurface";

export default function ProjectPropertiesDialog() {
  const open = useProjectProperties((s) => s.open);
  const close = useProjectProperties((s) => s.close);
  const comment = useApp((s) => s.projectComment);
  const nBooks = useApp((s) => s.workbooks.length);
  const nSheets = useApp((s) => s.datasets.length);
  const nNotes = useApp((s) => s.projectNotes.length);
  const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;
  const facts = [plural(nBooks, "workbook"), plural(nSheets, "sheet"), plural(nNotes, "note")];
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const restoreFocus = useDialogFocus(ref, open);
  const done = (): void => { endNoteEdit(); restoreFocus(); close(); };
  useEscapeSurface("modal", () => { done(); return true; }, open);
  if (!open) return null;
  return (
    <DialogSurface>
    <div className="qz-overlay-backdrop" onMouseDown={done}>
      <div className="qzk-glass qz-dialog" role="dialog" aria-labelledby={titleId} ref={ref} tabIndex={-1} onMouseDown={(e) => e.stopPropagation()}>
        <h2 id={titleId}>Project properties</h2>
        <p className="qzk-fig-meta">{facts.join(" · ")}</p>
        <label className="qzk-field-lbl" htmlFor={`${titleId}-c`}>Project comment</label>
        <textarea
          id={`${titleId}-c`}
          className="qz-input qzk-textarea"
          rows={6}
          maxLength={MAX_COMMENT_CHARS}
          value={comment}
          placeholder="What this project is, in a few lines"
          style={{ width: "100%", boxSizing: "border-box", resize: "vertical" }}
          onChange={(e) => editProjectComment(e.target.value)}
          onBlur={endNoteEdit}
        />
        <div className="qz-btn-row"><Button variant="primary" onClick={done}>Close</Button></div>
      </div>
    </div>
    </DialogSurface>
  );
}
