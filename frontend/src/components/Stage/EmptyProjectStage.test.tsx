// UX-D: the empty stage offers the primary start actions, wired to the SAME
// File-menu command bodies (a click really runs them), with shortcuts exposed
// via aria-keyshortcuts rather than inside the accessible names; and its CSS
// actually centres it (the bare .qzk-empty-project rule lost to
// .qzk-stage-cell's display:flex and the card sat at the top).

import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { runOpen, runImportEntry } = vi.hoisted(() => ({ runOpen: vi.fn(), runImportEntry: vi.fn() }));
vi.mock("../../lib/openWorkspaceCommand", () => ({ openWorkspaceCommand: () => runOpen }));
vi.mock("../../lib/importEntry", () => ({ runImportEntry }));

vi.mock("../../commands/recentProjectsCommands", async (orig) => ({ ...(await orig<object>()), openRecentProject: vi.fn() }));

import EmptyProjectStage from "./EmptyProjectStage";
import { openRecentProject } from "../../commands/recentProjectsCommands";
import { useLearningDialogs } from "../../store/learningDialogs";
import { useRecentProjects } from "../../store/recentProjects";
import { useApp } from "../../store/useApp";

beforeEach(() => {
  runOpen.mockClear();
  runImportEntry.mockClear();
  vi.mocked(openRecentProject).mockClear();
  useApp.setState({ datasets: [] });
  useRecentProjects.setState({ recentProjects: [] });
  useLearningDialogs.setState({ open: null });
});

describe("EmptyProjectStage", () => {
  it("offers Open, Import data, Sample data and nothing else; the Import shortcut stays out of its name", () => {
    render(<EmptyProjectStage />);
    const imp = screen.getByRole("button", { name: "Import data…" });
    expect(imp).toHaveAttribute("aria-keyshortcuts", expect.stringMatching(/^(Control|Meta)\+I$/));
    expect(imp).toHaveTextContent(/(Ctrl\+|⌘)I/); // shown visibly (UX-Q: "Ctrl+I" off macOS)
    const open = screen.getByRole("button", { name: "Open…" });
    expect(open).toHaveAttribute("aria-keyshortcuts", expect.stringMatching(/^(Control|Meta)\+O$/)); // step 6.6: Ctrl+O is Open…
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([expect.stringContaining("Open…"), expect.stringContaining("Import data…"), "Sample data…"]);
    expect(screen.queryByRole("region", { name: "Recent projects" })).toBeNull();
  });

  it("Sample data opens the sample gallery", () => {
    render(<EmptyProjectStage />);
    fireEvent.click(screen.getByRole("button", { name: "Sample data…" }));
    expect(useLearningDialogs.getState().open).toBe("gallery");
  });

  it("lists recent projects; a double-click starts ONE reopen", async () => {
    let finish: () => void = () => {};
    vi.mocked(openRecentProject).mockReturnValueOnce(new Promise<never>((r) => (finish = r as () => void)));
    useRecentProjects.setState({ recentProjects: [{ name: "analysis.dwk", path: "/work/analysis.dwk", at: new Date().toISOString() }] });
    render(<EmptyProjectStage />);
    const row = screen.getByRole("button", { name: /analysis\.dwk/ });
    fireEvent.click(row);
    fireEvent.click(row);
    expect(openRecentProject).toHaveBeenCalledTimes(1);
    expect(openRecentProject).toHaveBeenCalledWith("analysis.dwk", "/work/analysis.dwk");
    await act(async () => finish());
    fireEvent.click(row); // settled: a later, deliberate click reopens again
    expect(openRecentProject).toHaveBeenCalledTimes(2);
  });

  it("Open runs the open-workspace command's body", () => {
    render(<EmptyProjectStage />);
    fireEvent.click(screen.getByRole("button", { name: "Open…" }));
    expect(runOpen).toHaveBeenCalledTimes(1);
  });

  it("Import runs the import command (guard + native-aware chooser)", () => {
    render(<EmptyProjectStage />);
    fireEvent.click(screen.getByRole("button", { name: "Import data…" }));
    expect(runImportEntry).toHaveBeenCalledTimes(1);
  });

  it("styles the card with a selector that outranks .qzk-stage-cell", () => {
    const css = readFileSync("src/styles/shell.css", "utf8");
    expect(css).toMatch(/\.qzk-empty-project\.qzk-stage-cell[^{]*\{[^}]*display:\s*grid[^}]*place-items:\s*center/);
  });
});
