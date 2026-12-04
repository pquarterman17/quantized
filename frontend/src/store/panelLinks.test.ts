// Links between the axes of the panels of an imported page (docs/panels_own_contract.md, step 3): the one resolver gives a linked axis the
// range its source draws (straight, or factor and offset), chains follow, a link that cannot be followed is not applied (a missing or
// statistics source, a log axis that would reach zero, a cycle), the popup refuses what cannot work and writes the shared X axis of a flush
// stack on every panel of it, the page breaks a link whose source left it with a status line, and a zoom of one panel moves its group.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { axisDraft } from "../lib/axisDialogModel";
import { spatialComposition, spatialPanelsOf } from "../lib/composition";
import { linkPanelZoom } from "../components/Stage/spatialLinkSync";
import { commitPanelAxes, type PanelAxisDrafts } from "../lib/panelAxisCommit";
import { linkedRange, linkErrors, linkRefusal, type LinkDrafts } from "../lib/panelLinkEdit";
import { panelRangeKey } from "../lib/panelKey";
import { panelContext } from "../lib/panelScope";
import { ownPanelView, resolveSpatialViews, type PanelViews } from "../lib/panelViews";
import type { Dataset } from "../lib/types";
import { dropStalePanelViews, resetPanelView } from "./panelViewSet";
import { useApp } from "./useApp";

const sheet = (id: string): Dataset => ({ id, name: `${id}.csv`, data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["v"], units: [""], metadata: {} } });
const mk = (fig: string, row: number, col: number, extra = {}) => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [1, 10 + 5 * row + col] as [number, number], yLim: [0, 100 + row] as [number, number], xLog: false, yLog: false, row, col,
  sourceFigureIds: [fig], ...extra,
});
const P = [mk("a", 0, 0), mk("b", 0, 1), mk("c", 1, 0), mk("d", 1, 1)];
const K = P.map((p, i) => panelRangeKey(p, i));
const ctx = (key: string) => panelContext(useApp.getState(), key)!;
const held = () => useApp.getState().panelViews;
const resolve = (views: PanelViews, panels = P) => resolveSpatialViews(panels as never, views);

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet("d")], activeId: "d", history: [], future: [], status: "", composition: spatialComposition(P), originFigures: P.map((p) => ({ id: p.sourceFigureIds[0] })) as never });
});

describe("the resolver", () => {
  it("straight: the panel draws the range its source draws, and says so", () => {
    const r = resolve({ [K[1]]: { links: { x: { to: K[0] } } } });
    expect(r[1].xLim).toEqual([1, 10]);
    expect(r[1].links?.x).toEqual({ to: 0, factor: 1, offset: 0 });
    expect(r[1].yLim).toEqual(P[1].yLim); // the other axis is not linked
    expect(r[0]).toBe(resolve({ [K[1]]: { links: { x: { to: K[0] } } } })[0] && r[0]);
  });

  it("factor and offset; the source's own override and a chain are followed", () => {
    const r = resolve({ [K[0]]: { xLim: [2, 4] }, [K[1]]: { links: { x: { to: K[0], factor: 10, offset: 1 } } }, [K[3]]: { links: { x: { to: K[1] } } } });
    expect(r[1].xLim).toEqual([21, 41]);
    expect(r[3].xLim).toEqual([21, 41]);
  });

  it("a negative factor keeps the range ascending", () => {
    expect(resolve({ [K[1]]: { links: { y: { to: K[0], factor: -1 } } } })[1].yLim).toEqual([-100, 0]);
  });

  it("a link that cannot be followed is not applied: no source on the page, a statistics source, a cycle, a log axis that would reach zero", () => {
    expect(resolve({ [K[1]]: { links: { x: { to: "fig:gone@d" } } } })[1].xLim).toEqual(P[1].xLim);
    const withStat = [P[0], P[1], { ...P[2], stat: {} }, P[3]] as typeof P;
    expect(resolve({ [K[1]]: { links: { x: { to: K[2] } } } }, withStat)[1].xLim).toEqual(P[1].xLim);
    const cyc = resolve({ [K[0]]: { links: { x: { to: K[1] } } }, [K[1]]: { links: { x: { to: K[0] } } } });
    expect([cyc[0].links?.x, cyc[1].links?.x].filter(Boolean)).toHaveLength(0);
    expect(cyc[0].xLim).toEqual(P[0].xLim);
    const logP = [P[0], { ...P[1], xLog: true }, P[2], P[3]] as typeof P;
    expect(resolve({ [K[1]]: { links: { x: { to: K[0], offset: -5 } } } }, logP)[1].xLim).toEqual(P[1].xLim);
  });

  it("a saved link is validated where it is read; an untouched page returns the same array", () => {
    expect(ownPanelView({ [K[1]]: { links: { x: { to: K[0], factor: 0 }, y: { to: "nope" } } } } as never, K[1])).toBeUndefined();
    expect(ownPanelView({ [K[1]]: { links: { x: { to: K[0], factor: 2, offset: 1 } } } } as never, K[1])?.links).toEqual({ x: { to: K[0], factor: 2, offset: 1 } });
    expect(resolveSpatialViews(P as never, undefined)).toBe(P);
  });
});

describe("the Axis popup's Follow panel", () => {
  const x = (to: string, factor = "", offset = ""): LinkDrafts => ({ x: { to, factor, offset } });
  const link = (key: string, drafts: LinkDrafts) => commitPanelAxes(key, {} as PanelAxisDrafts, ctx(key).grid, "panel", drafts);

  it("writes the link (the panel's own range stays under it), is one undo step, and the panel then draws the source's range", () => {
    useApp.setState({ panelViews: { [K[1]]: { xLim: [3, 4], yLim: [5, 6] } } });
    expect(link(K[1], x(K[0], "2", "1"))).toMatchObject({ ok: true });
    expect(held()![K[1]]).toEqual({ xLim: [3, 4], yLim: [5, 6], links: { x: { to: K[0], factor: 2, offset: 1 } } }); // its own range stays, ignored while it follows
    expect(useApp.getState().history).toHaveLength(1);
    expect(ctx(K[1]).shown.xLim).toEqual([3, 21]);
    expect(axisDraft(ctx(K[1]).view, "x").to).toBe("21"); // the popup shows the linked range
    useApp.getState().undo();
    expect(held()![K[1]]).toEqual({ xLim: [3, 4], yLim: [5, 6] });
  });

  it("the popup shows the range the panel draws: as soon as a panel is chosen, after reopening, and its own again on (none)", () => {
    useApp.setState({ panelViews: { [K[1]]: { xLim: [400, 1250] } } }); // the panel's own range
    expect(axisDraft(ctx(K[1]).view, "x")).toMatchObject({ from: "400", to: "1250" });
    expect(linkedRange(ctx(K[1]), "x", { to: K[0], factor: "", offset: "" })).toEqual([1, 10]); // chosen, not yet applied
    expect(linkedRange(ctx(K[1]), "x", { to: K[0], factor: "2", offset: "1" })).toEqual([3, 21]);
    expect(linkedRange(ctx(K[1]), "x", { to: "", factor: "", offset: "" })).toEqual([400, 1250]); // (none): its own comes back
    link(K[1], x(K[0]));
    expect(axisDraft(ctx(K[1]).view, "x")).toMatchObject({ from: "1", to: "10" }); // reopened: the followed range
    expect(linkedRange(ctx(K[1]), "x", { to: "", factor: "", offset: "" })).toEqual([400, 1250]); // the link off: its own range is back, nothing was lost
  });

  it("the From and To the popup shows for a followed axis are never written as the user's range", () => {
    const d = { x: { ...axisDraft(ctx(K[1]).view, "x"), from: "1", to: "10" } } as PanelAxisDrafts; // what choosing the panel puts in the fields
    expect(commitPanelAxes(K[1], d, ctx(K[1]).grid, "panel", x(K[0]))).toMatchObject({ ok: true });
    expect(held()).toEqual({ [K[1]]: { links: { x: { to: K[0] } } } });
  });

  it("a link can be taken off again, leaving no empty record", () => {
    link(K[1], x(K[0]));
    link(K[1], x(""));
    expect(held()).toBeUndefined();
  });

  it("refuses itself, a panel that follows it already (a cycle), a statistics panel, a panel that is not there, a factor of 0", () => {
    link(K[0], x(K[1]));
    expect(link(K[1], x(K[0]))).toMatchObject({ ok: false, reason: expect.stringMatching(/follows this panel already/) });
    expect(link(K[1], x(K[1]))).toMatchObject({ ok: false, reason: expect.stringMatching(/itself/) });
    expect(link(K[1], x("fig:zzz@d"))).toMatchObject({ ok: false });
    expect(link(K[1], x(K[2], "0"))).toMatchObject({ ok: false, reason: expect.stringMatching(/other than 0/) });
    useApp.setState({ composition: spatialComposition([P[0], P[1], { ...P[2], stat: {} }, P[3]] as never) });
    expect(linkRefusal(ctx(K[1]), "x", 2)).toMatch(/statistics/);
    expect(linkErrors(ctx(K[1]), x(K[2]))).toHaveLength(1);
  });

  it("the shared X axis of a flush stack is linked on every panel of it, never to a panel of the same run, and Reset puts it back", () => {
    const stack = [mk("a", 0, 0), mk("b", 1, 0, { xLim: [1, 10] }), mk("c", 0, 1)] as never;
    useApp.setState({ composition: spatialComposition(stack) });
    const [s0, s1, s2] = (stack as typeof P).map((p, i) => panelRangeKey(p, i));
    expect(ctx(s1).run.map((r) => r.index)).toEqual([0, 1]); // panels 0 and 1 draw one X axis
    expect(linkRefusal(ctx(s1), "x", 0)).toMatch(/already share/);
    expect(link(s1, x(s2, "2"))).toMatchObject({ ok: true });
    expect(Object.keys(held()!).sort()).toEqual([s0, s1].sort());
    expect(held()![s0].links?.x?.to).toBe(s2);
    expect(ctx(s0).shown.xLim).toEqual(ctx(s1).shown.xLim);
    expect(resetPanelView(s1, [s0])).toBe(true);
    expect(held()).toBeUndefined();
  });
});

describe("a link whose source left the page", () => {
  it("is broken with a status line and the panel keeps its own range", () => {
    useApp.setState({ panelViews: { [K[1]]: { yLim: [1, 2], links: { x: { to: K[0] } } }, [K[3]]: { links: { y: { to: "fig:gone@d" } } } } });
    dropStalePanelViews(spatialPanelsOf(useApp.getState().composition)!);
    // the link to a panel that is there stays; the one to a panel that is not goes, and its record with it
    expect(held()).toEqual({ [K[1]]: { yLim: [1, 2], links: { x: { to: K[0] } } } });
    expect(useApp.getState().status).toMatch(/1 axis link was broken/);
    expect(ctx(K[3]).shown.yLim).toEqual(P[3].yLim);
  });
});

describe("the live zoom of a linked group", () => {
  const fake = (min: number, max: number) => {
    const u = { hooks: {} as Record<string, unknown[]>, scales: { x: { min, max }, y: { min: 0, max: 1 } }, setScale: vi.fn() };
    return u as unknown as uPlot & { setScale: ReturnType<typeof vi.fn> };
  };
  const fire = (u: uPlot, key: string) => (u.hooks.setScale as ((s: uPlot, k: string) => void)[]).forEach((h) => h(u, key));

  it("a zoom of the source moves every follower through factor and offset; a zoom of a follower moves the source and the others", () => {
    const resolved = resolve({ [K[1]]: { links: { x: { to: K[0], factor: 2, offset: 1 } } }, [K[2]]: { links: { x: { to: K[1] } } } });
    const plots = [fake(1, 10), fake(3, 21), fake(3, 21), fake(0, 1)];
    linkPanelZoom(plots, resolved as never);
    plots[0].scales.x = { min: 2, max: 4 } as never;
    fire(plots[0], "x");
    expect(plots[1].setScale).toHaveBeenCalledWith("x", { min: 5, max: 9 });
    expect(plots[2].setScale).toHaveBeenCalledWith("x", { min: 5, max: 9 });
    expect(plots[3].setScale).not.toHaveBeenCalled(); // not linked
    plots.forEach((p) => p.setScale.mockClear());
    plots[2].scales.x = { min: 11, max: 21 } as never; // the far end of the chain is zoomed
    fire(plots[2], "x");
    expect(plots[0].setScale).toHaveBeenCalledWith("x", { min: 5, max: 10 });
    expect(plots[1].setScale).toHaveBeenCalledWith("x", { min: 11, max: 21 });
  });

  it("a flush stack is one group by the same mechanism: X follows, Y does not, a panel outside it is left alone", () => {
    const stack = [mk("a", 0, 0, { xLim: [1, 10] }), mk("b", 1, 0, { xLim: [1, 10] }), mk("c", 0, 1)] as never;
    const plots = [fake(1, 10), fake(1, 10), fake(0, 5)];
    linkPanelZoom(plots, stack);
    plots[0].scales.x = { min: 2, max: 4 } as never;
    fire(plots[0], "x");
    expect(plots[1].setScale).toHaveBeenCalledWith("x", { min: 2, max: 4 });
    expect(plots[2].setScale).not.toHaveBeenCalled();
    fire(plots[0], "y");
    expect(plots[1].setScale).toHaveBeenCalledTimes(1); // Y is not shared by a stack
  });

  it("does nothing on a page with no link", () => {
    const plots = [fake(1, 2), fake(1, 2)];
    linkPanelZoom(plots, [P[0], P[1]] as never);
    expect(plots[0].hooks.setScale).toBeUndefined();
  });
});
