// The project's notes, comment and results log in the `.dwk` (lib/projectNotes.ts): save and reopen, an older file, malformed
// entries, the unchanged bytes of a project that never used them, and the v0.46.0 reading (keys it does not know are dropped, never gated).
import { describe, expect, it } from "vitest";

import { featuresV034WouldDrop, parseWorkspace, serializeWorkspace } from "./workspace";
import { MAX_LOG_ENTRIES, sanitizeProjectNotes, sanitizeResultsLog } from "./projectNotes";
import { noteMatches, noteSnippet } from "./projectNoteSearch";
import { shouldAutosave, type AutosaveState } from "../store/autosaveTrigger";
import { originNotesOf } from "../store/originNotesAdopt";
import type { Dataset } from "./types";

const VIEWPORT = { width: 5000, height: 5000 };
const ds: Dataset = { id: "d1", name: "D", data: { time: [0], values: [[1]], labels: ["a"], units: [""], metadata: {} } };
const note = { id: "n1", name: "Growth", text: "annealed at 650 C", mono: true, created: 5, updated: 9, source: "Notes1" };
const entry = { id: "l1", at: 7, what: "Curve fit: Gaussian", data: "D, rows 1-9", summary: "x0 = 1.2", resultId: "analysis-1" };

describe("project notes in the .dwk", () => {
  it("save and reopen keeps notes, comment and log exactly", () => {
    const text = serializeWorkspace({ datasets: [ds], projectNotes: [note], projectComment: "Tc series", resultsLog: [entry] });
    const back = parseWorkspace(text, VIEWPORT);
    expect(back.projectNotes).toEqual([note]);
    expect(back.projectComment).toBe("Tc series");
    expect(back.resultsLog).toEqual([entry]);
  });

  it("a project that never used them writes none of the three keys, and an older file reads as empty", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [ds] })) as Record<string, unknown>;
    for (const k of ["projectNotes", "projectComment", "resultsLog"]) expect(k in doc).toBe(false);
    const back = parseWorkspace(JSON.stringify(doc), VIEWPORT);
    expect([back.projectNotes, back.projectComment, back.resultsLog]).toEqual([[], "", []]);
  });

  it("v0.46.0 safe-drop: the file keeps its version, nothing is gated, and the three keys are outside v0.46.0's reader", () => {
    const text = serializeWorkspace({ datasets: [ds], projectNotes: [note], projectComment: "c", resultsLog: [entry] });
    const plain = serializeWorkspace({ datasets: [ds] });
    expect(JSON.parse(text).version).toBe(JSON.parse(plain).version);
    expect(featuresV034WouldDrop(JSON.parse(text))).toEqual([]);
  });

  it("a malformed entry is skipped, ids stay unique, a gone folder puts the note at the top", () => {
    const out = sanitizeProjectNotes([note, note, { id: 3 }, "x", { id: "n2", text: 5 }, { ...note, id: "n3", folderId: "gone" }, { ...note, id: "n4", folderId: "f1" }], new Set(["f1"]));
    expect(out.map((n) => n.id)).toEqual(["n1", "n3", "n4"]);
    expect(out[1].folderId).toBeUndefined();
    expect(out[2].folderId).toBe("f1");
  });

  it("the log keeps the newest entries", () => {
    const many = Array.from({ length: MAX_LOG_ENTRIES + 5 }, (_, i) => ({ ...entry, id: `l${i}` }));
    const out = sanitizeResultsLog(many);
    expect(out).toHaveLength(MAX_LOG_ENTRIES);
    expect(out[out.length - 1].id).toBe(`l${MAX_LOG_ENTRIES + 4}`);
  });

  it("any change to the notes, the comment or the log schedules an autosave", () => {
    const base = { datasets: [], projectNotes: [], projectComment: "", resultsLog: [] } as unknown as AutosaveState;
    expect(shouldAutosave(base, base)).toBe(false);
    expect(shouldAutosave({ ...base, projectNotes: [note] }, base)).toBe(true);
    expect(shouldAutosave({ ...base, projectComment: "x" }, base)).toBe(true);
    expect(shouldAutosave({ ...base, resultsLog: [entry] }, base)).toBe(true);
  });
});

describe("note search and Origin notes", () => {
  it("every word must be in the name or the text; the snippet is the matching line", () => {
    expect(noteMatches(note, "ANNEALED 650")).toBe(true);
    expect(noteMatches(note, "annealed 700")).toBe(false);
    expect(noteMatches(note, "growth")).toBe(true);
    expect(noteSnippet({ text: "a\nfoo annealed bar\nz" }, "annealed")).toBe("foo annealed bar");
    expect(noteSnippet({ text: "a" }, "zz")).toBe("");
  });

  it("collects the Origin notes of just-imported datasets only, leaving the metadata alone", () => {
    const meta = { origin_notes: { Notes1: "hello", Empty: "  " } };
    const a: Dataset = { ...ds, id: "a", data: { ...ds.data, metadata: meta } };
    const b: Dataset = { ...ds, id: "b", data: { ...ds.data, metadata: { origin_notes: { Other: "x" } } } };
    expect(originNotesOf([a, b], ["a"])).toEqual({ Notes1: "hello" });
    expect(a.data.metadata).toBe(meta);
  });
});
