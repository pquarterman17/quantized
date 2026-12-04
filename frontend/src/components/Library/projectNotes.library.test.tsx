// The project's notes through the real Library: the Library's own menu makes a note, a double-click opens its window, typing is one
// undo step per pause, and the row menu renames, duplicates, moves and deletes. Search finds a note by its TEXT.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../overlays/ParamDialog";
import NotesHost from "../workshops/notes/NotesHost";
import Library from "./Library";
import { LIBRARY_VIEW_PREFS_KEY } from "../../lib/libraryViewPrefs";
import { useProjectProperties } from "../../store/projectPropertiesDialog";
import { useApp } from "../../store/useApp";

vi.mock("../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

beforeAll(async () => {
  await import("./NotesSection");
  await import("./LibraryBackgroundMenu");
  await import("../../store/projectNotesRun");
});

const reset = (): void => {
  localStorage.removeItem(LIBRARY_VIEW_PREFS_KEY);
  useApp.setState({
    datasets: [], folders: [{ id: "f1", name: "Runs", parentId: null, order: 0 }], workbooks: [], expandedFolders: [], expandedWorkbookIds: [],
    originFigures: [], originFidelity: [], smartFolders: [], collections: [], reports: [], activeId: null, selectedIds: [], librarySelection: null,
    projectNotes: [], projectComment: "", resultsLog: [], openNoteIds: [], history: [], future: [],
  });
};
beforeEach(reset);
afterEach(() => vi.useRealTimers());

async function newNoteFromLibraryMenu(): Promise<void> {
  const aside = document.querySelector("aside.qzk-library") as HTMLElement;
  fireEvent.contextMenu(aside, { clientX: 20, clientY: 20 });
  fireEvent.click(await screen.findByRole("menuitem", { name: "New note" }));
  await waitFor(() => expect(useApp.getState().projectNotes).toHaveLength(1));
}

describe("notes in the Library", () => {
  it("the Library's menu makes a note; its row shows in the Notes group and double-click opens a window", async () => {
    render(<><Library /><NotesHost /></>);
    await newNoteFromLibraryMenu();
    expect(useApp.getState().projectNotes[0].name).toBe("Note");
    const group = await screen.findByTestId("notes-group");
    expect(within(group).getByText("Note")).toBeInTheDocument();
    // New opens its window already; close it and reopen by double-click.
    act(() => useApp.setState({ openNoteIds: [] }));
    expect(screen.queryByLabelText(/Text of note Note/)).toBeNull();
    fireEvent.doubleClick(within(group).getByText("Note"));
    expect(await screen.findByLabelText(/Text of note Note/)).toBeInTheDocument();
  });

  it("typing is one undo step per pause, and Undo takes the whole run back", async () => {
    render(<><Library /><NotesHost /></>);
    await newNoteFromLibraryMenu();
    const box = await screen.findByLabelText(/Text of note Note/);
    const before = useApp.getState().history.length;
    fireEvent.change(box, { target: { value: "a" } });
    fireEvent.change(box, { target: { value: "ab" } });
    fireEvent.change(box, { target: { value: "abc" } });
    expect(useApp.getState().projectNotes[0].text).toBe("abc");
    expect(useApp.getState().history.length).toBe(before + 1);
    fireEvent.blur(box); // leaving the box closes the run
    act(() => useApp.getState().undo());
    expect(useApp.getState().projectNotes[0].text).toBe("");
    expect(useApp.getState().projectNotes).toHaveLength(1); // the note itself is a step further back
  });

  it("renames, duplicates, moves into a folder and deletes through the row menu; each is undoable", async () => {
    render(<><Library /><NotesHost /></>);
    await newNoteFromLibraryMenu();
    act(() => useApp.setState({ openNoteIds: [] }));
    const open = async (item: string): Promise<void> => {
      fireEvent.click(await screen.findByRole("button", { name: /Note menu/ }));
      fireEvent.click(await screen.findByRole("menuitem", { name: item }));
    };
    vi.mocked(askParams).mockResolvedValueOnce({ name: "Sample log" });
    await open("Rename…");
    await waitFor(() => expect(useApp.getState().projectNotes[0].name).toBe("Sample log"));
    await open("Duplicate");
    await waitFor(() => expect(useApp.getState().projectNotes).toHaveLength(2));
    expect(useApp.getState().projectNotes[1].name).toBe("Sample log copy");
    vi.mocked(askParams).mockResolvedValueOnce({ folder: "f1" });
    fireEvent.click((await screen.findAllByRole("button", { name: /Note menu/ }))[0]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move to folder…" }));
    await waitFor(() => expect(useApp.getState().projectNotes[0].folderId).toBe("f1"));
    expect(await screen.findByText("in Runs")).toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole("button", { name: /Note menu/ }))[1]);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" })); // empty text: no confirm
    await waitFor(() => expect(useApp.getState().projectNotes).toHaveLength(1));
    act(() => useApp.getState().undo());
    expect(useApp.getState().projectNotes).toHaveLength(2);
  });

  it("deleting a folder never loses its notes: they show at the top, and undo puts them back in the folder", async () => {
    useApp.setState({ projectNotes: [{ id: "n1", name: "N", text: "x", created: 1, updated: 1, folderId: "f1" }] });
    render(<Library />);
    expect(await screen.findByText("in Runs")).toBeInTheDocument();
    act(() => useApp.getState().deleteFolder("f1"));
    await waitFor(() => expect(screen.queryByText("in Runs")).toBeNull());
    expect(screen.getByText("N")).toBeInTheDocument();
    act(() => useApp.getState().undo());
    expect(await screen.findByText("in Runs")).toBeInTheDocument();
  });

  it("the Library search box finds a note by its text and shows the matching line", async () => {
    useApp.setState({ projectNotes: [
      { id: "n1", name: "Growth", text: "line one\nSubstrate was annealed at 650 C\nend", created: 1, updated: 1 },
      { id: "n2", name: "Other", text: "nothing relevant", created: 1, updated: 1 },
    ] });
    render(<Library />);
    fireEvent.change(await screen.findByPlaceholderText(/filter|search/i), { target: { value: "annealed" } });
    const group = await screen.findByTestId("notes-group");
    expect(within(group).getByText("Growth")).toBeInTheDocument();
    expect(within(group).getByText(/Substrate was annealed/)).toBeInTheDocument();
    expect(within(group).queryByText("Other")).toBeNull();
  });
});

describe("project comment", () => {
  it("File > Project properties edits one comment, one undo step per pause", async () => {
    render(<NotesHost />);
    act(() => useProjectProperties.getState().show());
    const box = await screen.findByLabelText("Project comment");
    const before = useApp.getState().history.length;
    fireEvent.change(box, { target: { value: "Tc" } });
    fireEvent.change(box, { target: { value: "Tc series" } });
    expect(useApp.getState().projectComment).toBe("Tc series");
    expect(useApp.getState().history.length).toBe(before + 1);
    fireEvent.blur(box);
    act(() => useApp.getState().undo());
    expect(useApp.getState().projectComment).toBe("");
  });
});
