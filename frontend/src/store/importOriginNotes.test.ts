// An Origin import brings its notes windows into the project's Notes group IN THE IMPORT'S OWN UNDO STEP, and says so when a note
// does not fit. Through the real `importPaths`, the entry the Library's Import and a drop use.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { importFile } from "../lib/api";
import { MAX_NOTES } from "../lib/projectNotes";
import { importCore } from "./importDatasetsLazy";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), importFile: vi.fn(), uploadFile: vi.fn() }));
vi.mock("../lib/desktopBridge", async (orig) => ({ ...(await orig<Record<string, unknown>>()), probeSource: vi.fn(async () => null) }));

const payload = (notes: Record<string, string>) => ({
  time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: { origin_notes: notes },
});
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)); };

beforeAll(async () => { await importCore(); await import("./originNotesRun"); });
beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], folders: [], workbooks: [], activeId: null, selectedIds: [], projectNotes: [], history: [], future: [], status: "" });
});

describe("Origin notes on import", () => {
  it("become editable copies marked with their source; ONE undo takes books and notes, redo brings both", async () => {
    vi.mocked(importFile).mockResolvedValue(payload({ Notes1: "annealed", Notes2: "second" }) as never);
    await useApp.getState().importPaths(["C:/data/p.opju"]);
    await settle();
    const s = useApp.getState();
    expect(s.projectNotes.map((n) => [n.name, n.text, n.source])).toEqual([["Notes1", "annealed", "Notes1"], ["Notes2", "second", "Notes2"]]);
    expect((s.datasets[0].data.metadata as { origin_notes: object }).origin_notes).toEqual({ Notes1: "annealed", Notes2: "second" }); // the import's text is untouched
    act1(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useApp.getState().projectNotes).toHaveLength(0);
    act1(() => useApp.getState().redo());
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().projectNotes).toHaveLength(2);
  });

  it("an edit to a copy never reaches the imported metadata", async () => {
    vi.mocked(importFile).mockResolvedValue(payload({ Notes1: "orig" }) as never);
    await useApp.getState().importPaths(["C:/data/p.opju"]);
    await settle();
    const { editNoteText } = await import("./projectNotesRun");
    editNoteText(useApp.getState().projectNotes[0].id, "mine");
    expect((useApp.getState().datasets[0].data.metadata as { origin_notes: Record<string, string> }).origin_notes.Notes1).toBe("orig");
  });

  it("says so when notes do not fit: how many were copied, and that the metadata keeps the full text", async () => {
    useApp.setState({ projectNotes: Array.from({ length: MAX_NOTES - 1 }, (_, i) => ({ id: `n${i}`, name: `N${i}`, text: "", created: 0, updated: 0 })) });
    vi.mocked(importFile).mockResolvedValue(payload({ A: "a", B: "b", C: "c" }) as never);
    await useApp.getState().importPaths(["C:/data/p.opju"]);
    await settle();
    expect(useApp.getState().projectNotes).toHaveLength(MAX_NOTES);
    expect(useApp.getState().status).toMatch(new RegExp(`1 of 3 Origin notes copied: a project holds at most ${MAX_NOTES}.*metadata keeps the full text`));
  });

  it("an Undo before the notes arrive leaves no notes behind", async () => {
    vi.mocked(importFile).mockResolvedValue(payload({ Notes1: "x" }) as never);
    await useApp.getState().importPaths(["C:/data/p.opju"]);
    useApp.getState().undo(); // before the lazy chunk's adoption ran, if it has not
    await settle();
    expect(useApp.getState().datasets).toHaveLength(0);
    expect(useApp.getState().projectNotes).toHaveLength(0);
  });
});

function act1(fn: () => void): void { fn(); }
