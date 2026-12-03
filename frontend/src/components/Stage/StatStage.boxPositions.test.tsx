// An Origin page's boxes at their own positions (F-428) on the REAL stage, store and exporter: the groups are runs of equal comments on the
// drawn axis, so a dropped or reversed column re-forms them; a page without the proven pitch keeps the even slots to the pixel; screen and
// export carry the same x. (`statGroupPositions.test.ts` holds the rule and its wire fixture.)

import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsBox } from "../../lib/api";
import { activeStatExporter, type StatStageRequest } from "../../lib/statStageBridge";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import type { StatDrawData } from "./statRender";
import { plotRect } from "./statRender";
import { slotIndexAt } from "./statRenderSelection";
import { slotPlan } from "./statRenderSlots";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
const held = vi.hoisted(() => ({ painted: [] as unknown[] }));
vi.mock("./statRender", async (importOriginal) => {
  const real = await importOriginal<typeof import("./statRender")>();
  return { ...real, draw: (_c: unknown, _h: unknown, d: unknown) => void held.painted.push(d) };
});

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const LETTERS = ["B", "C", "D", "E", "F", "G"];
const COMMENTS = ["1", "1", "1", "2", "2", "2"];
const DS: Dataset = {
  id: "pos-ds", name: "Book1",
  data: {
    time: [0, 1, 2, 3, 4], labels: LETTERS, units: LETTERS.map(() => ""),
    values: [0, 1, 2, 3, 4].map((r) => LETTERS.map((_, c) => r + 1 + c * 0.1)),
    metadata: { origin_column_names: LETTERS, column_comments: Object.fromEntries(LETTERS.map((l, i) => [l, COMMENTS[i]])) },
  } as never,
};
type Slotted = StatDrawData & { slots?: { x?: number; label: string }[] | null; boxes: { label: string }[] };
const lastBox = () => [...held.painted].reverse().find((d) => (d as { boxes?: unknown })?.boxes) as Slotted | undefined;
const centres = (d: Slotted) => slotPlan(d.slots as never, d.boxes.map((b) => b.label)).slots.map((s) => s.cx);

beforeEach(() => {
  held.painted.length = 0;
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
});
const setup = (extra: object, yKeys = [0, 1, 2, 3, 4, 5]) => useApp.setState({
  theme: "dark", accent: "violet", datasets: [DS], activeId: "pos-ds", yKeys, xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {},
  statMode: true, showLegend: true, history: [], future: [],
  statPicks: { mode: "box", dist2Extra: { labelRow: "comments", groupRow: "comments", ...extra } },
} as never);
async function exported(): Promise<Record<string, unknown>> {
  const got: { req: StatStageRequest | null } = { req: null };
  const exporter = activeStatExporter({ polarMode: false, statMode: true })!;
  await act(async () => { await exporter("svg", { deliver: async (req) => void (got.req = req) }); });
  return got.req!.spec as unknown as Record<string, unknown>;
}

describe("the boxes of a page with the proven pitch", () => {
  it("stand 0.8 of a slot apart about their group's middle on screen, and the export posts the same x", async () => {
    setup({ groupPitch: 0.8 });
    render(<StatStage />);
    await waitFor(() => expect(lastBox()?.slots?.[0]?.x).toBeDefined());
    const d = lastBox()!;
    const xs = [1.2, 2, 2.8, 4.2, 5, 5.8];
    xs.forEach((x, i) => expect(d.slots?.[i]?.x).toBeCloseTo(x, 9));
    centres(d).forEach((cx, i) => expect(cx).toBeCloseTo((xs[i] - 0.5) / 6, 9)); // what the painters and the hit test use
    expect((await exported()).x_positions).toEqual(d.slots?.map((s) => s.x));
  });
  it("re-form with the drawn axis: a dropped first column makes groups of two and three", async () => {
    setup({ groupPitch: 0.8 }, [1, 2, 3, 4, 5]);
    render(<StatStage />);
    await waitFor(() => expect(lastBox()?.boxes).toHaveLength(5));
    const xs = [1.1, 1.9, 3.2, 4, 4.8];
    await waitFor(() => xs.forEach((x, i) => expect(lastBox()?.slots?.[i]?.x).toBeCloseTo(x, 9)));
  });
  it("keep the even slots to the pixel without the proven pitch, and for a colour-by pick or a group-by there is no claim", async () => {
    setup({});
    render(<StatStage />);
    await waitFor(() => expect(lastBox()?.boxes).toHaveLength(6));
    const d = lastBox()!;
    expect(d.slots?.some((s) => s.x !== undefined) ?? false).toBe(false);
    centres(d).forEach((cx, i) => expect(cx).toBeCloseTo((i + 0.5) / 6, 12));
    expect((await exported()).x_positions).toBeUndefined();
  });
  it("are not claimed when a drawn column has no group text", async () => {
    useApp.setState({ datasets: [{ ...DS, data: { ...DS.data, metadata: { ...(DS.data.metadata as object), column_comments: { B: "1", C: "1" } } } }] } as never);
    setup({ groupPitch: 0.8 });
    useApp.setState({ datasets: [{ ...DS, data: { ...DS.data, metadata: { ...(DS.data.metadata as object), column_comments: { B: "1", C: "1" } } } }] } as never);
    render(<StatStage />);
    await waitFor(() => expect(lastBox()?.boxes).toHaveLength(6));
    expect(lastBox()?.slots?.some((s) => s.x !== undefined) ?? false).toBe(false);
  });
  it("are hit by their own position: a click on a box picks that box", async () => {
    setup({ groupPitch: 0.8 });
    render(<StatStage />);
    await waitFor(() => expect(lastBox()?.slots?.[0]?.x).toBeDefined());
    const d = lastBox()!;
    const rect = plotRect(800, 500, d);
    const at = (x: number) => rect.x + ((x - 0.5) / 6) * rect.w; // the pixel of position x
    const hits = [1.2, 2, 2.8, 4.2, 5, 5.8].map((x) => slotIndexAt(800, 500, at(x), rect.y + 5, 6, d));
    expect(hits).toEqual([0, 1, 2, 3, 4, 5]);
    // between two boxes of different groups the nearer box wins
    expect(slotIndexAt(800, 500, at(3.4), rect.y + 5, 6, d)).toBe(2);
    expect(slotIndexAt(800, 500, at(3.7), rect.y + 5, 6, d)).toBe(3);
  });
});
