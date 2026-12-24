// An unsaved Figure Page draft survives Save and reopen (the dialog used to warn that closing discards it, and a project
// save wrote nothing of it). Real store, real serializer and parser: the open session goes into the file as `pageDraft`
// and comes back as the session with its window open; a project with no open session writes no such key.

import { beforeEach, describe, expect, it } from "vitest";

import type { PageSlot } from "../lib/figurepageActions";
import { createPageDocument } from "../lib/pageDocumentActions";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { useApp } from "./useApp";

const VIEWPORT = { width: 1280, height: 800 };
const save = (): string => serializeWorkspace({ ...useApp.getState(), plotWindows: useApp.getState().windowsForSave() });
const reopen = (json: string): void => {
  useApp.setState({ pageSession: null, figurePageOpen: false });
  useApp.getState().loadWorkspace(parseWorkspace(json, VIEWPORT));
};
const slots: PageSlot[] = [
  { source: { kind: "figure", id: "fig-1", name: "Hysteresis" }, label: null, title: "My title", linkX: "A" },
  { source: null, label: "(z)", title: null },
];

describe("an unsaved Figure Page draft in the project file", () => {
  beforeEach(() => {
    useApp.getState().clearAll();
    useApp.setState({ pageSession: null, figurePageOpen: false, pages: [] });
  });

  it("writes no key when no page window is open, or when the new page is empty", () => {
    expect(JSON.parse(save())).not.toHaveProperty("pageDraft");
    const draft = createPageDocument({ id: "figurepage-draft-x", name: "Untitled page", rows: 1, cols: 2 });
    useApp.setState({ pageSession: { key: "k", draft, slots: [{ source: null, label: null, title: null }, { source: null, label: null, title: null }] } });
    expect(JSON.parse(save())).not.toHaveProperty("pageDraft");
  });

  it("keeps the draft, its name, grid and slots, through save and reopen, and reopens the window on it", () => {
    const draft = createPageDocument({ id: "figurepage-draft-x", name: "Draft of fig 3", rows: 1, cols: 2 });
    useApp.setState({ pageSession: { key: "k", draft, slots } });
    const json = save();
    expect((JSON.parse(json) as { pageDraft: { draft: { name: string } } }).pageDraft.draft.name).toBe("Draft of fig 3");

    reopen(json);
    const s = useApp.getState();
    expect(s.figurePageOpen).toBe(true);
    expect(s.pageSession?.draft.name).toBe("Draft of fig 3");
    expect(s.pageSession?.draft.id).toBe("figurepage-draft-x");
    expect(s.pageSession?.slots).toEqual(slots);
    expect(s.status).toContain('restored your unsaved figure page "Draft of fig 3"'); // the load says why the window opened
    expect(s.pages).toEqual([]); // still not a saved page
    expect(save()).toContain("Draft of fig 3"); // and it keeps surviving further saves
  });

  it("drops a graph-window source the file no longer has, and says so", () => {
    const draft = createPageDocument({ id: "d", name: "D", rows: 1, cols: 1 });
    useApp.setState({ pageSession: { key: "k", draft, slots: [{ source: { kind: "window", id: "gone", name: "Graph 9" }, label: "(a)", title: null }] } });
    const parsed = parseWorkspace(save(), VIEWPORT);
    expect(parsed.pageDraft?.slots[0]).toEqual({ source: null, label: "(a)", title: null });
    expect(parsed.migrationWarnings?.some((w) => w.includes("Graph 9"))).toBe(true);
    expect(parsed.migrationWarnings).toHaveLength(1); // the dropped source's warning stands for the restore note too
  });

  it("opening a project with no draft closes the page window, so the last project's session is not saved into it", () => {
    const draft = createPageDocument({ id: "old", name: "Old project's page", rows: 1, cols: 2 });
    useApp.setState({ pageSession: { key: "k", draft, slots }, figurePageOpen: true });
    useApp.getState().loadWorkspace(parseWorkspace(JSON.stringify({ ...JSON.parse(save()), pageDraft: undefined }), VIEWPORT));
    expect(useApp.getState().pageSession).toBeNull();
    expect(useApp.getState().figurePageOpen).toBe(false);
    expect(JSON.parse(save())).not.toHaveProperty("pageDraft");
  });

  it("a malformed draft is ignored, never thrown", () => {
    const doc = JSON.parse(save()) as Record<string, unknown>;
    expect(parseWorkspace(JSON.stringify({ ...doc, pageDraft: { draft: 5, slots: "x" } }), VIEWPORT).pageDraft).toBeUndefined();
  });
});
