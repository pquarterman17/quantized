// A find answers late (the XRD search takes a while): a hand edit made while it
// ran is newer than its answer, so the answer is dropped, never landed over it.

import { renderHook, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, Peak } from "../../../lib/types";
import { recipeFindAll } from "./recipeSteps";
import { type CandidateSegment, usePeakCandidates } from "./usePeakCandidates";

vi.mock("./recipeSteps", () => ({ recipeFindAll: vi.fn() }));

const X = [0, 1, 2, 3, 4, 5, 6];
const Y = [0, 1, 5, 1, 0, 3, 0];
const peak = (center: number): Peak => ({ center, height: 5, bg: 0, fwhm: 1 }) as Peak;
const active = {
  id: "d1", name: "run", data: { time: X, values: Y.map((y) => [y]), labels: ["y"], units: [""], metadata: {} },
} as Dataset;
const segment = { x: X, gapCount: 0, sourceCount: X.length, binding: { yKey: 0, xKey: null } } as CandidateSegment;
const inputs = {
  active, step: 1, segment, workingY: Y, baseline: null, find: {} as never, xKey: null,
  onReplaced: vi.fn(), peakLeft: vi.fn(), peakJoined: vi.fn(),
};

const centers = (h: { current: ReturnType<typeof usePeakCandidates> }) => h.current.candidates.map((c) => c.center);

describe("usePeakCandidates: a hand edit during a running find", () => {
  let land: (p: Peak[]) => void;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(recipeFindAll).mockResolvedValueOnce({ peaks: [peak(2), peak(5)], rest: [], setAside: false, direction: "up" as const });
    vi.mocked(recipeFindAll).mockImplementationOnce(() => new Promise((r) => { land = (p) => r({ peaks: p, rest: [], setAside: false, direction: "up" as const }); }));
  });

  async function findTwiceThen(edit: (r: ReturnType<typeof usePeakCandidates>) => void) {
    const { result } = renderHook(() => usePeakCandidates(inputs));
    await act(() => result.current.runFind());
    expect(centers(result)).toEqual([2, 5]);
    let second!: Promise<void>;
    act(() => { second = result.current.runFind(); });
    await waitFor(() => expect(result.current.findBusy).toBe(true));
    act(() => edit(result.current));
    expect(result.current.findBusy).toBe(false);
    await act(async () => { land([peak(2), peak(5)]); await second; });
    return result;
  }

  it("keeps a removed peak removed", async () => {
    expect(centers(await findTwiceThen((r) => r.removePeak(1)))).toEqual([2]);
  });

  it("keeps a peak excluded", async () => {
    const r = await findTwiceThen((h) => h.togglePeak(1));
    expect(r.current.candidates.map((c) => c.included)).toEqual([true, false]);
  });

  it("keeps an added peak", async () => {
    expect((await findTwiceThen((r) => r.addPeakAt(5))).current.candidates).toHaveLength(3);
  });
});
