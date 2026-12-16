import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import StatusBar from "./StatusBar";
import { OFFLINE_LABEL, OFFLINE_LABEL_DELAY_MS } from "./useOfflineLabel";
import { HEALTHY } from "../../lib/autosaveGenerations";
import { useConnection } from "../../lib/lifecycle";
import { useAutosaveStatus } from "../../store/autosaveStatus";
import { useApp } from "../../store/useApp";

vi.mock("../../autosaveStartupRestore", () => ({ retryAutosaveRestoreNow: vi.fn(() => true) }));

beforeEach(() => {
  vi.useFakeTimers();
  useApp.setState({ status: "ready", datasets: [], activeId: null });
  useConnection.setState({ connected: true, stale: null });
  useAutosaveStatus.setState({ health: HEALTHY });
});
afterEach(() => vi.useRealTimers());

describe("StatusBar says so when the server connection drops", () => {
  it("only after the connection has stayed down a few seconds", () => {
    render(<StatusBar />);
    expect(screen.queryByText(OFFLINE_LABEL)).not.toBeInTheDocument();
    act(() => useConnection.setState({ connected: false }));
    act(() => void vi.advanceTimersByTime(OFFLINE_LABEL_DELAY_MS - 100));
    expect(screen.queryByText(OFFLINE_LABEL)).not.toBeInTheDocument(); // a blip before the first socket opens says nothing
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByText(OFFLINE_LABEL)).toBeInTheDocument();
  });
  it("and clears the moment it answers again", () => {
    render(<StatusBar />);
    act(() => useConnection.setState({ connected: false }));
    act(() => void vi.advanceTimersByTime(OFFLINE_LABEL_DELAY_MS + 100));
    act(() => useConnection.setState({ connected: true }));
    expect(screen.queryByText(OFFLINE_LABEL)).not.toBeInTheDocument();
  });
  it("defers to the stale-session hint, which says what to do", () => {
    render(<StatusBar />);
    act(() => useConnection.setState({ connected: false, stale: "qz was relaunched — reload this page" }));
    act(() => void vi.advanceTimersByTime(OFFLINE_LABEL_DELAY_MS + 100));
    expect(screen.queryByText(OFFLINE_LABEL)).not.toBeInTheDocument();
    expect(screen.getByText("qz was relaunched — reload this page")).toBeInTheDocument();
  });
});
