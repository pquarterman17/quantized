// The windows of the project's notes (lib/projectNotes.ts): one tool window per open note, docked or floating like the other tool
// windows (the first open one may dock; the rest float). Plain text with a monospace switch. Typing is ONE undo step per pause
// (store/projectNotesRun.ts `editNoteText`); the box ends the run when it loses focus. Closing a window never touches the note.

import { MAX_NOTE_CHARS, type ProjectNote } from "../../../lib/projectNotes";
import { endNoteEdit, closeNote, editNoteText, setNoteMono } from "../../../store/projectNotesRun";
import { useApp } from "../../../store/useApp";
import ToolWindow from "../../overlays/ToolWindow";

function NoteWindow({ note, first }: { note: ProjectNote; first: boolean }) {
  return (
    <ToolWindow id={`note-${note.id}`} title={note.name} width={420} dockable={first} onClose={() => closeNote(note.id)}>
      <textarea
        className="qz-input qzk-textarea qzk-note-text"
        aria-label={`Text of note ${note.name}`}
        value={note.text}
        maxLength={MAX_NOTE_CHARS}
        spellCheck
        rows={14}
        style={{ width: "100%", boxSizing: "border-box", resize: "vertical", fontFamily: note.mono ? "var(--font-mono, 'JetBrains Mono', monospace)" : undefined }}
        onChange={(e) => editNoteText(note.id, e.target.value)}
        onBlur={endNoteEdit}
      />
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 6 }}>
        <label className="qzk-report-caption">
          <input type="checkbox" checked={!!note.mono} onChange={(e) => setNoteMono(note.id, e.target.checked)} /> Monospace
        </label>
        <span style={{ flex: 1 }} />
        <span className="qzk-fig-meta">{note.source ? `copy of Origin note ${note.source} · ` : ""}{note.text.length.toLocaleString()} characters</span>
      </div>
    </ToolWindow>
  );
}

export default function NoteWindows() {
  const ids = useApp((s) => s.openNoteIds);
  const notes = useApp((s) => s.projectNotes);
  return (
    <>
      {ids.map((id, i) => {
        const note = notes.find((n) => n.id === id);
        return note ? <NoteWindow key={id} note={note} first={i === 0} /> : null;
      })}
    </>
  );
}
