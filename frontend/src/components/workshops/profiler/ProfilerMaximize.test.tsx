import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsContour, statsDesirability, statsProfile, type ProfileResponse, type ProfilerModel } from "../../../lib/api/modelEvaluate";
import { useProfilerStore } from "../../../store/profiler";
import { ProfilerPanel } from "./ProfilerPanel";

vi.mock("../../../lib/api/modelEvaluate", () => ({
  statsProfile: vi.fn(), statsContour: vi.fn(), statsDesirability: vi.fn(),
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const MODEL = {
  response: "a",
  factors: [{ name: "T", kind: "continuous", mean: 600 }],
  terms: [["T"]], center_polynomials: true, parameters: [], coefficients: [], covariance: [], df_error: 8, rmse: 0.1,
  ranges: { T: [300, 900] },
} as unknown as ProfilerModel;

function profileFor(current: Record<string, number | string | null>): ProfileResponse {
  const pred = 3 + Number(current["T"]) / 1000;
  const xs = [300, 600, 900];
  return {
    response: "a", alpha: 0.05, t_crit: 2, df_error: 8, rmse: 0.1,
    current: { settings: current, predicted: pred, se: 0.05, lower: pred - 0.1, upper: pred + 0.1 },
    factors: [{ name: "T", kind: "continuous", x: xs, range: [300, 900], predicted: xs.map((x) => 3 + x / 1000), se: [0.05, 0.05, 0.05],
      lower: xs.map((x) => 2.9 + x / 1000), upper: xs.map((x) => 3.1 + x / 1000) }],
  };
}

interface Deferred { resolve: (t: number) => void; reject: (e: Error) => void; signal?: AbortSignal }
let pending: Deferred[] = [];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsProfile).mockReset().mockImplementation((body) => Promise.resolve(profileFor(body.current)));
  vi.mocked(statsContour).mockReset().mockResolvedValue({
    x_factor: "T", y_factor: "T", x: [300, 900], y: [1, 3], z: [[1, 2], [3, 4]], se: [[0, 0], [0, 0]], current: {},
  });
  pending = [];
  vi.mocked(statsDesirability).mockReset().mockImplementation((_body, signal) => new Promise((resolve, reject) => {
    pending.push({ resolve: (t) => resolve({ settings: { T: t } } as never), reject, signal });
  }));
  useProfilerStore.setState({ open: true, request: { model: MODEL, label: "a" } });
});

const slider = () => screen.getByLabelText("T setting") as HTMLInputElement;
const button = () => screen.getByRole("button", { name: /Maximiz/ });
const flush = () => act(async () => { await Promise.resolve(); });

async function armed() {
  const view = render(<ProfilerPanel />);
  await screen.findByTestId("profiler-readout");
  fireEvent.click(screen.getByLabelText("Desirability"));
  await waitFor(() => expect(button()).toBeTruthy());
  await waitFor(() => expect(slider()).toBeTruthy());
  return view;
}
const changeGoal = (v: string) => fireEvent.change(screen.getByLabelText("Desirability goal"), { target: { value: v } });

describe("Profiler maximize desirability", () => {
  it("ignores a late result after the goal changed and a newer maximize ran", async () => {
    await armed();
    fireEvent.click(button());
    changeGoal("minimize");
    fireEvent.click(button());
    expect(pending).toHaveLength(2);
    await act(async () => { pending[1]!.resolve(450); });
    await waitFor(() => expect(slider().value).toBe("450"));
    await act(async () => { pending[0]!.resolve(800); });
    await flush();
    expect(slider().value).toBe("450");
  });

  it("shows no error for a late rejection of a superseded request", async () => {
    await armed();
    fireEvent.click(button());
    changeGoal("minimize");
    await act(async () => { pending[0]!.reject(new Error("late boom")); });
    await flush();
    expect(screen.queryByText(/late boom/)).toBeNull();
  });

  it("drops a result that arrives after the user moved a setting", async () => {
    await armed();
    fireEvent.click(button());
    fireEvent.change(slider(), { target: { value: "500" } });
    await act(async () => { pending[0]!.resolve(800); });
    await flush();
    expect(slider().value).toBe("500");
  });

  it("does not update state or warn when the Profiler unmounts first", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = await armed();
    fireEvent.click(button());
    const req = pending[0]!;
    unmount();
    expect(req.signal?.aborted).toBe(true);
    await act(async () => { req.resolve(800); });
    await act(async () => { req.reject(new Error("x")); });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("applies a same-source successful run and clears the pending state", async () => {
    await armed();
    fireEvent.click(button());
    expect(button().getAttribute("aria-busy")).toBe("true");
    expect(button().textContent).toBe("Maximizing…");
    await act(async () => { pending[0]!.resolve(700); });
    await waitFor(() => expect(slider().value).toBe("700"));
    expect(button().getAttribute("aria-busy")).toBe("false");
    expect(button().textContent).toBe("Maximize desirability");
  });

  it("a second click supersedes the first", async () => {
    await armed();
    fireEvent.click(button());
    fireEvent.click(button());
    expect(pending).toHaveLength(2);
    expect(pending[0]!.signal?.aborted).toBe(true);
    await act(async () => { pending[0]!.resolve(800); });
    await flush();
    expect(slider().value).not.toBe("800");
    expect(button().getAttribute("aria-busy")).toBe("true");
    await act(async () => { pending[1]!.resolve(350); });
    await waitFor(() => expect(slider().value).toBe("350"));
  });
});
