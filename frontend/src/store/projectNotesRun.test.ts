// The note actions through the real store: names, duplicates, limits, Origin adoption, folder moves and undo.
import { beforeEach, describe, expect, it } from "vitest";

import { MAX_NOTES } from "../lib/projectNotes";
import { adoptOriginNotes, deleteNote, duplicateNote, editNoteText, endNoteEdit, logResult, moveNote, newNote, renameNote } from "./projectNotesRun";
import { useApp } from "./useApp";

beforeEach(() => {
  useApp.setState({ projectNotes: [], projectComment: "", resultsLog: [], openNoteIds: [], history: [], future: [], folders: [{ id: "f1", name: "Runs", parentId: null, order: 0 }] });
});

describe("project note actions", () => {
  it("names stay unique and a rename to a taken name gets a number", () => {
    const a = newNote()!;
    const b = newNote()!;
    expect(useApp.getState().projectNotes.map((n) => n.name)).toEqual(["Note", "Note (2)"]);
    renameNote(b, "note");
    expect(useApp.getState().projectNotes[1].name).toBe("note (2)");
    expect(useApp.getState().openNoteIds).toEqual([a, b]);
  });

  it("move refuses a folder that does not exist and returns to the top with null", () => {
    const id = newNote()!;
    moveNote(id, "nope");
    expect(useApp.getState().projectNotes[0].folderId).toBeUndefined();
    moveNote(id, "f1");
    expect(useApp.getState().projectNotes[0].folderId).toBe("f1");
    moveNote(id, null);
    expect("folderId" in useApp.getState().projectNotes[0]).toBe(false);
  });

  it("delete closes the window and undo brings the note back", () => {
    const id = newNote()!;
    editNoteText(id, "text");
    endNoteEdit();
    deleteNote(id);
    expect(useApp.getState().openNoteIds).toEqual([]);
    useApp.getState().undo();
    expect(useApp.getState().projectNotes[0].text).toBe("text");
  });

  it("a duplicate is a separate note with the same text", () => {
    const id = newNote()!;
    editNoteText(id, "x");
    const copy = duplicateNote(id)!;
    const [a, b] = useApp.getState().projectNotes;
    expect(copy).not.toBe(id);
    expect([b.name, b.text]).toEqual(["Note copy", a.text]);
  });

  it("stops at the limit with a status line instead of growing", () => {
    useApp.setState({ projectNotes: Array.from({ length: MAX_NOTES }, (_, i) => ({ id: `n${i}`, name: `N${i}`, text: "", created: 0, updated: 0 })) });
    expect(newNote()).toBeNull();
    expect(useApp.getState().projectNotes).toHaveLength(MAX_NOTES);
  });

  it("adopting Origin notes marks the source, never twice for the same text, and edits the copy only", () => {
    expect(adoptOriginNotes({ Notes1: "from Origin" })).toBe(1);
    expect(adoptOriginNotes({ Notes1: "from Origin" })).toBe(0);
    const n = useApp.getState().projectNotes[0];
    expect([n.name, n.source]).toEqual(["Notes1", "Notes1"]);
    editNoteText(n.id, "mine");
    expect(adoptOriginNotes({ Notes1: "from Origin" })).toBe(1); // the edited copy no longer equals the import
  });

  it("the log appends and is not an undo step", () => {
    logResult({ what: "Fit", data: "D", summary: "a" });
    const h = useApp.getState().history.length;
    logResult({ what: "Fit 2", data: "D", summary: "b" });
    expect(useApp.getState().history.length).toBe(h);
    expect(useApp.getState().resultsLog.map((e) => e.what)).toEqual(["Fit", "Fit 2"]);
  });
});
