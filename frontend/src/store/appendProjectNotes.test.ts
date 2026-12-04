// Append Project and the project's notes, comment and results log (lib/projectNotesMerge.ts), through the real `appendWorkspace`,
// and the results log watch seeing a producer that REPLACES a result.
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { ANALYSIS_RESULT_VERSION, type AnalysisResult } from "../lib/analysisResult";
import { mergeProjectNotes } from "../lib/projectNotesMerge";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import type { Dataset } from "../lib/types";
import { watchResultsLog } from "./resultsLogWatch";
import { useApp } from "./useApp";

const ds = (id: string): Dataset => ({ id, name: id, data: { time: [0], values: [[1]], labels: ["a"], units: [""], metadata: {} } });
const note = (id: string, name: string, text = "t") => ({ id, name, text, created: 1, updated: 1 });
const ids = (() => { let n = 0; return () => `new-${++n}`; })();

describe("append project: notes and comment", () => {
  beforeEach(() => useApp.setState({ datasets: [ds("a")], workbooks: [], projectNotes: [note("n1", "Growth", "mine")], projectComment: "", resultsLog: [], history: [], future: [] }));

  const incoming = (notes: ReturnType<typeof note>[], comment: string, log = [{ id: "l", at: 1, what: "x", data: "", summary: "" }]) =>
    parseWorkspace(serializeWorkspace({ datasets: [ds("b")], projectNotes: notes, projectComment: comment, resultsLog: log }), { width: 5000, height: 5000 });

  it("joins the notes with new ids and unique names, keeps this comment, takes the other's only if this one is empty, never copies the log", async () => {
    await useApp.getState().appendWorkspace(incoming([note("n1", "Growth", "theirs")], "their comment"));
    const s = useApp.getState();
    expect(s.projectNotes.map((n) => [n.name, n.text])).toEqual([["Growth", "mine"], ["Growth (2)", "theirs"]]);
    expect(new Set(s.projectNotes.map((n) => n.id)).size).toBe(2);
    expect(s.projectComment).toBe("their comment");
    expect(s.resultsLog).toEqual([]);
    expect(s.status).toMatch(/1 of 1 note appended/);
  });

  it("a non-empty comment of this project stays; the appended one becomes a note, so no text is lost; one undo takes it all back", async () => {
    useApp.setState({ projectComment: "mine" });
    await useApp.getState().appendWorkspace(incoming([], "theirs"));
    const s = useApp.getState();
    expect(s.projectComment).toBe("mine");
    expect(s.projectNotes.find((n) => n.name === "Comment of the appended project")?.text).toBe("theirs");
    act(() => useApp.getState().undo());
    expect(useApp.getState().projectNotes.map((n) => n.name)).toEqual(["Growth"]);
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a"]);
  });

  it("the pure merge reports notes that find no room", () => {
    const many = Array.from({ length: 500 }, (_, i) => note(`n${i}`, `N${i}`));
    const r = mergeProjectNotes(many, "", [note("x", "X")], "", ids);
    expect([r.notes.length, r.dropped]).toEqual([500, 1]);
    expect(r.note).toMatch(/0 of 1 note appended; 1 not appended: a project holds at most 500/);
  });
});

describe("results log watch", () => {
  const result = (id: string): AnalysisResult => ({
    version: ANALYSIS_RESULT_VERSION, id, name: `Fit ${id}`, producer: { id: "curvefit", label: "Curve fit", version: 1 },
    sources: [], outputs: [], warnings: [], createdAt: new Date().toISOString(),
  });
  it("logs a result that REPLACES another in one set (the list is not longer)", async () => {
    useApp.setState({ analysisResults: [result("old")], resultsLog: [] });
    const stop = watchResultsLog();
    act(() => useApp.setState({ analysisResults: [result("new")] }));
    await waitFor(() => expect(useApp.getState().resultsLog.map((e) => e.resultId)).toEqual(["new"]));
    stop();
  });
});
