// The learning aids through their real entry points: the Help commands from the
// real registry, the lazy host, the dialogs' own buttons, and the Preferences
// switch.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildAppActions } from "../../../appCommands";
import { workflowPrefsSlot } from "../../../lib/workflowPrefs";
import { TIPS } from "../../../lib/learning/tips";
import { useHintLog } from "../../../store/hintLog";
import { useLearningDialogs } from "../../../store/learningDialogs";
import { historyTop, toastWithUndo } from "../../../lib/undoToast";
import { toast, useToasts } from "../../../store/toasts";
import { SAMPLES } from "../../../store/learningSamples";
import { useApp } from "../../../store/useApp";
import PrefsGeneralPane from "../PrefsGeneralPane";
import LearningHost, { resetStartupTipForTests } from "./LearningHost";

// Read from disk: vitest hands an empty string for a ?raw stylesheet import.
const shellCss = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../styles/shell.css"), "utf8");
const command = (id: string) => buildAppActions(useApp.getState).find((a) => a.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useApp.setState(useApp.getInitialState(), true);
  useLearningDialogs.setState({ open: null });
  useHintLog.getState().clear();
  useToasts.setState({ toasts: [] });
  resetStartupTipForTests();
});
afterEach(cleanup);

describe("Recent hints", () => {
  it("is a Help command that lists a toast with its action, and Clear empties it", () => {
    render(<LearningHost />);
    act(() => toast("Imported 2 files", "ok", { action: { label: "Undo", onClick: () => {} } }));
    act(() => command("recent-hints").run());
    expect(screen.getByRole("dialog", { name: "Recent hints" })).toBeTruthy();
    expect(screen.getByText(/Imported 2 files/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo: Imported 2 files" })).toBeTruthy(); // the toast's own action
    fireEvent.click(screen.getByRole("button", { name: "Clear hints" }));
    expect(screen.getByText(/Nothing yet/)).toBeTruthy();
  });

  it("Esc closes it", () => {
    render(<LearningHost />);
    act(() => command("recent-hints").run());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useLearningDialogs.getState().open).toBeNull();
  });
});

describe("Sample gallery", () => {
  it("lists every sample, and Open adds the worksheet and closes the gallery", async () => {
    render(<LearningHost />);
    act(() => command("sample-gallery").run());
    expect(screen.getAllByRole("button", { name: /^Open / })).toHaveLength(6);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open Decay with error bars" })));
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["sample-decay.dat"]);
    expect(useLearningDialogs.getState().open).toBeNull();
  });

  it("lays the cards out in an auto-fill grid: none is absolutely positioned, and each Open is clickable", async () => {
    // jsdom loads no stylesheet, so give it the app's own: .qzk-glass { position: absolute } is what piled the cards up.
    const sheet = document.createElement("style");
    sheet.textContent = shellCss;
    document.head.appendChild(sheet);
    try {
      render(<LearningHost />);
      act(() => command("sample-gallery").run());
      const list = screen.getByRole("list", { name: "Samples" });
      const cards = within(list).getAllByRole("listitem");
      expect(shellCss.length).toBeGreaterThan(1000);
      expect(cards).toHaveLength(6);
      for (const c of cards) expect(getComputedStyle(c).position).not.toBe("absolute");
      expect(getComputedStyle(list).gridTemplateColumns).toBe("repeat(auto-fill, minmax(230px, 1fr))");
      for (const s of SAMPLES) {
        if (!screen.queryByRole("dialog", { name: "Sample gallery" })) act(() => command("sample-gallery").run());
        const before = useApp.getState().datasets.length;
        await act(async () => fireEvent.click(screen.getByRole("button", { name: `Open ${s.title}` })));
        expect(useApp.getState().datasets.length, s.title).toBeGreaterThan(before);
      }
    } finally {
      sheet.remove();
    }
  });
});

describe("Tip of the day", () => {
  it("opens from Help with Next and Previous, and stays off at start by default", () => {
    render(<LearningHost />);
    expect(screen.queryByRole("dialog")).toBeNull(); // fail closed: no popup on start
    act(() => command("tip-of-the-day").run());
    expect(screen.getByText(TIPS[0]!.title)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText(TIPS[1]!.title)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText(TIPS[TIPS.length - 1]!.title)).toBeTruthy();
    expect(screen.getByText(new RegExp(TIPS[TIPS.length - 1]!.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))).toBeTruthy();
  });

  it("Show at start turns the startup tip on, and the next launch shows a tip", () => {
    render(<LearningHost />);
    act(() => command("tip-of-the-day").run());
    fireEvent.click(screen.getByRole("switch", { name: "Show at start" }));
    expect(workflowPrefsSlot.load().showTipAtStart).toBe(true);
    cleanup();
    useLearningDialogs.setState({ open: null });
    resetStartupTipForTests();
    render(<LearningHost />);
    expect(screen.getByRole("dialog", { name: "Tip of the day" })).toBeTruthy();
  });

  it("Preferences > General has the same switch", () => {
    render(<PrefsGeneralPane />);
    const sw = screen.getByRole("switch", { name: "Show a tip at start" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    expect(workflowPrefsSlot.load().showTipAtStart).toBe(true);
  });
});

describe("Recent hints: a toast's action is clickable", () => {
  it("runs the handler once through the live toast's path, takes the live toast down, and closes the log", () => {
    const onClick = vi.fn();
    render(<LearningHost />);
    act(() => toast("Imported 2 files", "ok", { action: { label: "Open", onClick } }));
    expect(useToasts.getState().toasts).toHaveLength(1);
    act(() => command("recent-hints").run());
    fireEvent.click(screen.getByRole("button", { name: "Open: Imported 2 files" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(useToasts.getState().toasts).toHaveLength(0); // same dismissal as clicking the live button
    expect(useLearningDialogs.getState().open).toBeNull();
    act(() => command("recent-hints").run());
    const spent = screen.getByRole("button", { name: "Open: Imported 2 files" }) as HTMLButtonElement;
    expect(spent.disabled).toBe(true);
    fireEvent.click(spent);
    expect(onClick).toHaveBeenCalledTimes(1); // never twice
  });

  it("a keep action leaves the live toast up, exactly as the live button does", () => {
    const onClick = vi.fn();
    render(<LearningHost />);
    act(() => toast("Saved", "ok", { action: { label: "Copy", onClick, keep: true } }));
    act(() => command("recent-hints").run());
    fireEvent.click(screen.getByRole("button", { name: "Copy: Saved" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(useToasts.getState().toasts).toHaveLength(1);
  });

  it("a question toast (several choices) stays text: answering a stale question could lose data", () => {
    const choose = vi.fn();
    render(<LearningHost />);
    act(() => toast("Restore the last project?", "info", { actions: [{ label: "Append", onClick: choose }, { label: "Replace", onClick: choose }] }));
    act(() => command("recent-hints").run());
    expect(screen.queryByRole("button", { name: /Replace/ })).toBeNull();
    expect(screen.getByText(/offered: Replace/)).toBeTruthy();
    expect(choose).not.toHaveBeenCalled();
  });

  it("an Undo from the log keeps the toast's own staleness check: later edits make it refuse", () => {
    useApp.setState({ history: [], future: [] });
    render(<LearningHost />); // starts the log
    useApp.getState().recordHistory("delete x");
    const top = historyTop();
    act(() => toastWithUndo("Removed x", "ok", top));
    useApp.getState().recordHistory("another edit"); // something came after
    act(() => command("recent-hints").run());
    const before = useApp.getState().history.length;
    fireEvent.click(screen.getByRole("button", { name: /^Undo: Removed x/ }));
    expect(useApp.getState().history).toHaveLength(before); // nothing was undone
    expect(useToasts.getState().toasts.some((t) => /other edits came after/.test(t.msg))).toBe(true);
  });
});

describe("Sample gallery thumbnails", () => {
  it("every card carries a picture drawn from its own worksheet", () => {
    render(<LearningHost />);
    act(() => command("sample-gallery").run());
    for (const id of ["decay", "groups", "heatmap", "fit", "ternary", "surface"]) {
      const svg = screen.getByTestId(`sample-thumb-${id}`);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.querySelectorAll("path, circle, rect").length).toBeGreaterThan(3);
    }
  });
});
