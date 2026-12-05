// Opening a large imported page applies and draws in long synchronous tasks, so the Stage shows its own sign from the
// moment the page is chosen until its first draw (lib/pageOpenSign.ts + PageOpeningSign). The sign must (1) be on the
// Stage before the apply starts, (2) stay while a slow apply and first draw run, (3) go when the first draw lands, and
// (4) never flash for a fast page: it is invisible for PAGE_SIGN_DELAY_MS (a CSS animation delay, which also runs while
// the main thread is blocked, which a timer could not).
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Stage from "./Stage";
import { PAGE_SIGN_DELAY_MS } from "./PageOpeningSign";
import { openPageWithSign } from "../../lib/pageOpenSign";
import { usePendingOps } from "../../store/pendingOps";
import { useApp } from "../../store/useApp";

vi.mock("../windows/WindowCanvas", () => ({ default: () => <div>plot-canvas</div> }));
vi.mock("../windows/WindowWorkspaceControls", () => ({ default: () => null }));
vi.mock("../windows/useWindowCommands", () => ({ useWindowCommands: () => {} }));
vi.mock("../history/useHistoryCommands", () => ({ useHistoryCommands: () => {} }));

const sign = (c: HTMLElement) => c.querySelector<HTMLElement>(".qzk-stage-busy");
const tick = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  usePendingOps.setState({ ops: [] });
  useApp.setState({
    datasets: [{ id: "d1", name: "d.dat", data: { time: [0, 1], values: [[1], [2]], labels: ["a"], units: [""], metadata: {} } }] as never,
    activeId: "d1", stageTab: "plot", plotWindows: [], pages: [], reports: [], originFigures: [], editableFigures: [], figureDocs: [], analysisResults: [],
  });
});

describe("the Stage's sign while a page opens", () => {
  it("is on the Stage before the apply starts, stays through a slow apply and goes at the first draw", async () => {
    const { container } = render(<Stage />);
    expect(sign(container)).toBeNull();
    let drawn = false;
    const seenAtApply: boolean[] = [];
    const apply = vi.fn(() => { seenAtApply.push(sign(container) !== null); });
    let done = false;
    const open = openPageWithSign(apply, () => drawn).then(() => { done = true; });
    await act(async () => {}); // the op's first render
    expect(sign(container)).not.toBeNull();
    expect(sign(container)!.textContent).toContain("Opening page");
    expect(apply).not.toHaveBeenCalled(); // the browser gets a frame to paint the sign first
    await tick(120);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(seenAtApply).toEqual([true]);
    expect(sign(container)).not.toBeNull(); // the apply returned, nothing drawn yet
    drawn = true;
    await act(async () => { await open; });
    expect(done).toBe(true);
    expect(sign(container)).toBeNull();
    expect(usePendingOps.getState().ops).toHaveLength(0);
  });

  it("never flashes for a fast page: invisible for the delay, and gone before the delay is over", async () => {
    const { container } = render(<Stage />);
    const started = Date.now();
    let during: HTMLElement | null = null;
    const open = openPageWithSign(() => { during = sign(container); }, () => true);
    await act(async () => { await open; });
    expect(Date.now() - started).toBeLessThan(PAGE_SIGN_DELAY_MS + 100); // a fast page, even on a loaded machine
    expect(during).not.toBeNull();
    expect(during!.style.animationDelay).toBe(`${PAGE_SIGN_DELAY_MS}ms`);
    expect(PAGE_SIGN_DELAY_MS).toBeGreaterThanOrEqual(150);
    expect(sign(container)).toBeNull();
  });

  it("ends the sign when the apply throws, and holds no op", async () => {
    const { container } = render(<Stage />);
    await act(async () => { await openPageWithSign(() => { throw new Error("boom"); }, () => true).catch(() => undefined); });
    expect(sign(container)).toBeNull();
    expect(usePendingOps.getState().ops).toHaveLength(0);
  });
});
