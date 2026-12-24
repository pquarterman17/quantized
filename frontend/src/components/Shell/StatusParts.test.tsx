// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { useCursorPosition } from "../../store/cursorPosition";
import { useLearningDialogs } from "../../store/learningDialogs";
import { resetNotificationCountsForTests, toast, useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { useHistoryCommands } from "../history/useHistoryCommands";
import StatusBar, { StatusPart } from "./StatusBar";
import { buildUiCommands } from "../../commands/uiCommands";

const ds = { id: "d1", name: "a.csv", data: { time: [0, 1], values: [[1], [2]], labels: ["A"], units: [""], metadata: {} } };

// The parts load after the app; here they are loaded up front.
beforeAll(() => StatusPart.preload());

beforeEach(() => {
  resetNotificationCountsForTests();
  useToasts.setState({ toasts: [] });
  useCursorPosition.setState({ at: null });
  useApp.setState({ status: "", datasets: [ds], activeId: "d1", history: [], future: [], yScale: "linear" });
});

describe("the last edit", () => {
  it("is named, and its link undoes it through the Edit menu's command", async () => {
    renderHook(() => useHistoryCommands());
    render(<StatusBar />);
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
    act(() => useApp.getState().setYScale("log"));
    const undo = screen.getByRole("button", { name: "Undo last edit" });
    fireEvent.click(undo);
    await waitFor(() => expect(useApp.getState().yScale).toBe("linear"));
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
    expect(useToasts.getState().toasts.at(-1)?.msg).toBe("undid: change Y scale");
  });
});

describe("the cursor", () => {
  it("shows x, y and the nearest curve while there is a position, and is not announced", () => {
    render(<StatusBar />);
    expect(screen.queryByTestId("status-cursor")).toBeNull();
    act(() => useCursorPosition.setState({ at: { x: "4.5 s", y: "3.1 V", curve: "Alpha" } }));
    const el = screen.getByTestId("status-cursor");
    expect(el.textContent).toBe("x 4.5 s, y 3.1 V · Alpha");
    expect(el.closest("[aria-live]")).toBeNull();
  });
});

describe("notifications", () => {
  it("opens the list; a new error marks the button until it is opened", () => {
    render(<StatusBar />);
    act(() => toast("fine", "ok"));
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
    act(() => toast("broken", "danger"));
    fireEvent.click(screen.getByRole("button", { name: "Notifications (new error)" }));
    expect(useLearningDialogs.getState().open).toBe("hints");
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
  });
});

describe("excluded rows", () => {
  it("has no switch here: it is a View setting with a command", () => {
    render(<StatusBar />);
    expect(screen.queryByRole("button", { name: /excluded rows/i })).toBeNull();
  });

  it("the View command flips the setting", () => {
    const command = buildUiCommands(useApp.getState).find((a) => a.id === "toggle-excluded-rows")!;
    const before = useApp.getState().excludedDisplay;
    command.run();
    expect(useApp.getState().excludedDisplay).not.toBe(before);
    command.run();
    expect(useApp.getState().excludedDisplay).toBe(before);
  });
});
