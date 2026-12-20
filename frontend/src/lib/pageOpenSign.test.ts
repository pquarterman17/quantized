import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { STILL_MS, openPageWithSign, watchFirstDraw } from "./pageOpenSign";
import { deferOriginFigureApply, originApplyDeferred } from "../store/originFigureApply";
import { OPENING_PAGE_OP, beginOp, endOp, usePendingOps } from "../store/pendingOps";

const labels = () => usePendingOps.getState().ops.map((o) => o.label);
afterEach(() => { usePendingOps.setState({ ops: [] }); });

describe("openPageWithSign", () => {
  it("registers the op, applies after a paint, and ends the op once the first draw landed", async () => {
    const order: string[] = [];
    let drawn = false;
    const open = openPageWithSign(() => order.push(`apply:${labels().join()}`), () => drawn);
    expect(labels()).toEqual([OPENING_PAGE_OP]);
    expect(order).toEqual([]); // nothing ran before the browser could paint the sign
    await waitFor(() => expect(order).toEqual([`apply:${OPENING_PAGE_OP}`]));
    expect(labels()).toEqual([OPENING_PAGE_OP]);
    drawn = true;
    await open;
    expect(labels()).toEqual([]);
  });

  it("ends the op when the apply throws", async () => {
    await expect(openPageWithSign(() => { throw new Error("x"); }, () => true)).rejects.toThrow("x");
    expect(labels()).toEqual([]);
  });
});

describe("watchFirstDraw", () => {
  it("lands when a new canvas is on the Stage, or when the Stage has been still; never while a fetch or deferred apply runs", async () => {
    document.body.innerHTML = '<section class="qzk-stage-cell"><canvas id="old"></canvas></section>';
    const w = watchFirstDraw();
    expect(w.landed()).toBe(false); // nothing new yet, the DOM just watched
    document.querySelector(".qzk-stage-cell")!.append(document.createElement("canvas"));
    expect(w.landed()).toBe(true);
    const id = beginOp("Loading page…");
    expect(w.landed()).toBe(false);
    endOp(id);
    expect(w.landed()).toBe(true);
    w.stop();
    const still = watchFirstDraw();
    expect(still.landed()).toBe(false);
    await new Promise((r) => setTimeout(r, STILL_MS + 50));
    expect(still.landed()).toBe(true);
    still.stop();
  });
});

describe("the sign holds for an apply that waits for source books", () => {
  it("is deferred while the books resolve, and not after", async () => {
    let finish: () => void = () => undefined;
    const settled = new Promise<void>((r) => { finish = r; });
    const calls: string[] = [];
    const get = (() => ({
      datasets: [{ id: "b1", pending: {} }],
      setStatus: () => undefined,
      status: "",
      resolveDatasets: () => settled,
      applyOriginFigure: (id: string) => calls.push(id),
    })) as never;
    expect(deferOriginFigureApply(get, "fig", ["b1"])).toBe(true);
    expect(originApplyDeferred()).toBe(true);
    finish();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(["fig"]);
    expect(originApplyDeferred()).toBe(false);
  });
});
