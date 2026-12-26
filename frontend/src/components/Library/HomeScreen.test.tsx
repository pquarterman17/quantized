// The empty-Library home screen (MAIN_PLAN #38). It COMPOSES the #31 recents /
// working-path stores and the #32 recovery health — so the tests care most
// about it staying non-destructive and never inventing a signal it cannot know.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import HomeScreen, { stateBadge } from "./HomeScreen";
import { useAutosaveStatus } from "../../store/autosaveStatus";
import { useApp } from "../../store/useApp";
import { useRecentProjects } from "../../store/recentProjects";
import { useWorkingPaths } from "../../store/workingPaths";

// Typed with the param it actually receives — `vi.fn(async () => …)` infers a
// zero-arg signature, which type-checks in the test run but fails the build.
const pathState = vi.fn(async (_path: string): Promise<string> => "ok");
vi.mock("../../lib/desktopBridge", () => ({ pathState: (p: string) => pathState(p) }));

const noop = () => {};

beforeEach(() => {
  vi.clearAllMocks();
  pathState.mockResolvedValue("ok");
  useApp.setState({
    recent: [], datasets: [], activeId: null, importWizardOpen: false,
    stageTab: "plot", groupKey: null,
  });
  useRecentProjects.setState({ recentProjects: [] });
  useWorkingPaths.setState({ paths: [], current: "" });
  useAutosaveStatus.setState({ health: { savedAt: null, error: null, count: 0 } });
});

describe("stateBadge", () => {
  it("shows nothing for a healthy or unknown source", () => {
    // A badge on every healthy row is noise, and "unknown" — no bridge to ask —
    // must not be dressed up as a problem.
    expect(stateBadge("ok")).toBeNull();
    expect(stateBadge("unknown")).toBeNull();
  });

  it("marks an unreadable (permission-denied) source as present, not missing (P1.1)", () => {
    expect(stateBadge("permission_denied")?.text).toBe("no access");
    expect(stateBadge("permission_denied")?.tone).not.toBe(stateBadge("missing")?.tone);
  });

  it("distinguishes offline from missing", () => {
    expect(stateBadge("offline")?.text).toBe("offline");
    expect(stateBadge("missing")?.text).toBe("missing");
    expect(stateBadge("offline")?.tone).not.toBe(stateBadge("missing")?.tone);
  });
});

describe("HomeScreen", () => {
  const recent = [{ name: "scan.dat", size: 1, at: new Date().toISOString(), path: "/d/scan.dat" }];

  it("repeats nothing the start page offers: no import, sample or recent-project rows (6.3)", () => {
    useRecentProjects.setState({ recentProjects: [{ name: "analysis.dwk", path: "/work/analysis.dwk", at: new Date().toISOString() }] });
    render(<HomeScreen onImport={noop} />);
    expect(screen.queryByRole("button", { name: /Import data/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /analysis\.dwk/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Plot a curve" })).toBeNull();
  });

  it("lists recent files", () => {
    useApp.setState({ recent });
    render(<HomeScreen onImport={noop} />);
    expect(screen.getByText(/scan\.dat/)).toBeInTheDocument();
  });

  it("marks an OFFLINE source without offering to clean it up", () => {
    // Non-destructive by construction: an unmounted share is shown and nothing
    // more — no automatic relink, no "tidy your recents".
    pathState.mockResolvedValue("offline");
    useApp.setState({ recent });
    render(<HomeScreen onImport={noop} />);
    return waitFor(() => expect(screen.getByText("offline")).toBeInTheDocument());
  });

  it("does not probe a pathless entry", async () => {
    // A browser upload never had a path; claiming to know its state would be a
    // false signal.
    useApp.setState({ recent: [{ name: "up.csv", size: 1, at: new Date().toISOString() }] });
    render(<HomeScreen onImport={noop} />);
    await waitFor(() => expect(screen.getByText("up.csv")).toBeInTheDocument());
    expect(pathState).not.toHaveBeenCalled();
  });

  it("lists working paths and can pin one", () => {
    useWorkingPaths.setState({
      paths: [{ path: "/data/xrd", label: "xrd", pinned: false, usedAt: 1 }],
      current: "",
    });
    render(<HomeScreen onImport={noop} />);
    expect(screen.getByText("xrd")).toBeInTheDocument();
    screen.getByRole("button", { name: "Pin xrd" }).click();
    expect(useWorkingPaths.getState().paths[0].pinned).toBe(true);
  });

  // The recent ✕ and the working-path ☆ were <span role="button"> with no
  // (or a -1) tabIndex, so neither could be reached from the keyboard.
  describe("keyboard access to the row controls", () => {
    const tabTo = async (user: ReturnType<typeof userEvent.setup>, target: HTMLElement) => {
      for (let k = 0; k < 60 && document.activeElement !== target; k++) await user.tab();
    };

    it("Tab reaches the recent-file remove control, and removing keeps focus off <body>", async () => {
      // Removing the entry unmounts the focused button. Focus left on <body>
      // arms the global Delete shortcut, which removes the active dataset.
      const user = userEvent.setup();
      useApp.setState({ recent });
      render(<HomeScreen onImport={noop} />);
      const remove = screen.getByRole("button", { name: "Remove scan.dat from recent" });
      await tabTo(user, remove);
      expect(remove).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(useApp.getState().recent).toEqual([]);
      expect(document.activeElement).not.toBe(document.body);
    });

    it("Tab reaches the pin toggle and Enter pins the path", async () => {
      const user = userEvent.setup();
      useWorkingPaths.setState({
        paths: [{ path: "/data/xrd", label: "xrd", pinned: false, usedAt: 1 }],
        current: "",
      });
      render(<HomeScreen onImport={noop} />);
      const pin = screen.getByRole("button", { name: "Pin xrd" });
      await tabTo(user, pin);
      expect(pin).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(useWorkingPaths.getState().paths[0].pinned).toBe(true);
      // The row is still shown, so focus comes back to the toggle itself.
      expect(screen.getByRole("button", { name: "Unpin xrd" })).toHaveFocus();
    });

    it("unpinning a path that drops out of the shown six keeps focus off <body>", async () => {
      // Unpinned paths sort by recency; the oldest one falls past the six shown,
      // so the focused Unpin button unmounts.
      const user = userEvent.setup();
      const newer = Array.from({ length: 6 }, (_, k) => ({
        path: `/data/p${k}`, label: `p${k}`, pinned: false, usedAt: 10 + k,
      }));
      useWorkingPaths.setState({
        paths: [{ path: "/data/old", label: "old", pinned: true, usedAt: 1 }, ...newer],
        current: "",
      });
      render(<HomeScreen onImport={noop} />);
      const unpin = screen.getByRole("button", { name: "Unpin old" });
      await tabTo(user, unpin);
      expect(unpin).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(screen.queryByRole("button", { name: /pin old$/i })).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
    });

    it("absorbs Delete on a focused row control instead of letting it remove the dataset", () => {
      useApp.setState({ recent });
      useWorkingPaths.setState({
        paths: [{ path: "/data/xrd", label: "xrd", pinned: false, usedAt: 1 }],
        current: "",
      });
      render(<HomeScreen onImport={noop} />);
      for (const name of ["Remove scan.dat from recent", "Pin xrd"]) {
        const control = screen.getByRole("button", { name });
        control.focus();
        expect(fireEvent.keyDown(control, { key: "Delete" })).toBe(false); // defaultPrevented
      }
      // No dataset to check here: Home only shows over an empty Library. The
      // end-to-end check against the real global listener is in
      // ErrorRolesCard.test.tsx.
    });
  });

  it("reports autosave health, and shouts when it is failing", () => {
    useAutosaveStatus.setState({ health: { savedAt: 1, error: "quota", count: 2 } });
    render(<HomeScreen onImport={noop} />);
    expect(screen.getByRole("alert")).toHaveTextContent("autosave is failing");
  });

  it("says so plainly when nothing is autosaved yet", () => {
    render(<HomeScreen onImport={noop} />);
    expect(screen.getByText("Nothing autosaved yet since the app started")).toBeInTheDocument();
  });
});
