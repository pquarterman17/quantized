// Repeat groups are held by layer id: every row edit keeps them on the same layers (lib/reflWsRepeat, reflWsRepeatOps).

import { describe, expect, it } from "vitest";

import { deleteLayer, insertLayer, reorderLayer } from "../../../lib/reflWsLayerOps";
import { orderedGroups, repeatProblems } from "../../../lib/reflWsRepeat";
import { groupRows, insertSuperlattice, moveGroup, patchTopInterface, setRepeatCount, setTopInterface, ungroup, writeOut, MAX_WRITE_OUT_ROWS } from "../../../lib/reflWsRepeatOps";
import type { WsModel } from "./reflWsTypes";
import { layer, makeModel } from "./modelPane.testkit";

// air, cap, A, B, buffer, substrate; the group is A+B.
function grouped(count = 20): WsModel {
  const m = makeModel({
    layers: [layer("amb", "Air", 0, 0), layer("cap", "Cap", 40), layer("a", "A", 30), layer("b", "B", 15), layer("buf", "Buffer", 60), layer("sub", "Si", 0, 2e-6)],
  });
  const r = groupRows(m, "A", ["b", "a"], count);
  if (typeof r === "string") throw new Error(r);
  return r.model;
}
const ids = (m: WsModel): string[] => m.layers.map((l) => l.id);
const members = (m: WsModel): string[][] => (m.repeats ?? []).map((g) => g.layerIds);
const spans = (m: WsModel) => orderedGroups(m.layers, m.repeats).map((g) => [g.span.first, g.span.last, g.group.count]);

describe("grouping", () => {
  it("holds ids in row order and the positions only come from the rows", () => {
    const m = grouped();
    expect(members(m)).toEqual([["a", "b"]]);
    expect(spans(m)).toEqual([[2, 3, 20]]);
  });
  it("refuses rows that are not next to each other, the ends, nesting and a bad count", () => {
    const m = grouped();
    expect(groupRows(m, "A", ["cap", "buf"], 3)).toMatch(/next to each other/);
    expect(groupRows(m, "A", ["amb"], 3)).toMatch(/incident medium/);
    expect(groupRows(m, "A", ["cap", "a"], 3)).toMatch(/already in a repeat group/);
    expect(groupRows(m, "A", ["cap"], 0)).toMatch(/1 to 500/);
    expect(groupRows(m, "A", ["cap"], 501)).toMatch(/1 to 500/);
    expect(groupRows(m, "A", ["cap"], 2.5)).toMatch(/whole number/);
  });
  it("ungroup returns the plain rows and regrouping the same ids restores the group", () => {
    const m = grouped();
    const plain = ungroup(m, "A", m.repeats![0].id);
    expect(plain.repeats).toBeUndefined();
    expect(ids(plain)).toEqual(ids(m));
    const again = groupRows(plain, "A", ["a", "b"], 20);
    expect(typeof again).not.toBe("string");
    expect(members((again as { model: WsModel }).model)).toEqual(members(m));
  });
  it("changes the count without touching the rows, and refuses 0 and 501", () => {
    const m = grouped();
    const g = m.repeats![0].id;
    const n = setRepeatCount(m, "A", g, 7) as WsModel;
    expect(n.repeats![0].count).toBe(7);
    expect(n.layers).toBe(m.layers);
    expect(setRepeatCount(m, "A", g, 20)).toBe(m);
    expect(setRepeatCount(m, "A", g, 0)).toMatch(/1 to 500/);
    expect(setRepeatCount(m, "A", g, 501)).toMatch(/1 to 500/);
  });
});

describe("a row edit never moves a group onto other layers", () => {
  it("inserting before, after and inside", () => {
    const m = grouped();
    const before = insertLayer(m, "cap")!;
    expect(members(before.model)).toEqual([["a", "b"]]);
    expect(spans(before.model)).toEqual([[3, 4, 20]]);
    const afterLast = insertLayer(m, "b")!;
    expect(members(afterLast.model)).toEqual([["a", "b"]]);
    const inside = insertLayer(m, "a")!;
    expect(members(inside.model)).toEqual([["a", inside.id, "b"]]);
    expect(spans(inside.model)).toEqual([[2, 4, 20]]);
  });
  it("deleting one member, all members, and a layer that is not a member", () => {
    const m = grouped();
    expect(members(deleteLayer(m, "a"))).toEqual([["b"]]);
    expect(spans(deleteLayer(m, "a"))).toEqual([[2, 2, 20]]);
    const none = deleteLayer(deleteLayer(m, "a"), "b");
    expect(none.repeats).toBeUndefined();
    expect(members(deleteLayer(m, "cap"))).toEqual([["a", "b"]]);
    expect(spans(deleteLayer(m, "cap"))).toEqual([[1, 2, 20]]);
  });
  it("moving a member within the group keeps it and reorders the period", () => {
    const m = grouped();
    const r = reorderLayer(m, "a", 3);
    expect(ids(r)).toEqual(["amb", "cap", "b", "a", "buf", "sub"]);
    expect(members(r)).toEqual([["b", "a"]]);
    expect(spans(r)).toEqual([[2, 3, 20]]);
  });
  it("moving a member out of the group, above and below, removes it from the group", () => {
    const m = grouped();
    const down = reorderLayer(m, "b", 4);
    expect(members(down)).toEqual([["a"]]);
    expect(spans(down)).toEqual([[2, 2, 20]]);
    const up = reorderLayer(m, "a", 1);
    expect(members(up)).toEqual([["b"]]);
    expect(spans(up)).toEqual([[3, 3, 20]]);
  });
  it("moving a row into the group joins it, past the group does not", () => {
    const m = grouped();
    const into = reorderLayer(m, "cap", 2); // between a and b
    expect(ids(into)).toEqual(["amb", "a", "cap", "b", "buf", "sub"]);
    expect(members(into)).toEqual([["a", "cap", "b"]]);
    const past = reorderLayer(m, "cap", 3); // below b: past the whole group
    expect(ids(past)).toEqual(["amb", "a", "b", "cap", "buf", "sub"]);
    expect(members(past)).toEqual([["a", "b"]]);
    expect(spans(past)).toEqual([[1, 2, 20]]);
    const above = reorderLayer(m, "buf", 1);
    expect(members(above)).toEqual([["a", "b"]]);
    expect(spans(above)).toEqual([[3, 4, 20]]);
  });
  it("moves the whole group, with the rows it passes keeping their places in order", () => {
    const m = grouped();
    const up = moveGroup(m, "A", m.repeats![0].id, 1);
    expect(ids(up)).toEqual(["amb", "a", "b", "cap", "buf", "sub"]);
    expect(spans(up)).toEqual([[1, 2, 20]]);
    const down = moveGroup(m, "A", m.repeats![0].id, 99);
    expect(ids(down)).toEqual(["amb", "cap", "buf", "a", "b", "sub"]);
    expect(spans(down)).toEqual([[3, 4, 20]]);
  });
  it("a snapshot taken before an edit restores the group (undo is the earlier model)", () => {
    const m = grouped();
    const edited = deleteLayer(deleteLayer(m, "a"), "b");
    expect(edited.repeats).toBeUndefined();
    expect(members(m)).toEqual([["a", "b"]]);
  });
  it("constraints keep naming the same layer when rows move around a group", () => {
    const m = { ...grouped(), constraints: [{ id: "c", target: "L4.thickness", expr: "L2.thickness" }] };
    const moved = moveGroup(m, "A", m.repeats![0].id, 99);
    // buf was row 4 and is row 2 now; a was row 2 and is row 3.
    expect(moved.constraints[0]).toMatchObject({ target: "L2.thickness", expr: "L3.thickness" });
  });
});

describe("the top interface and write out", () => {
  it("turns the top roughness on from the first row's value and off again", () => {
    const m = grouped();
    const g = m.repeats![0].id;
    const on = setTopInterface(m, "A", g, true);
    expect(on.repeats![0].topRoughness).toMatchObject({ value: 5, vary: false });
    expect(patchTopInterface(on, "A", g, { value: 9 }).repeats![0].topRoughness!.value).toBe(9);
    expect(setTopInterface(on, "A", g, false).repeats![0].topRoughness).toBeUndefined();
  });
  it("writes the repeats out as independent rows below, and constraints follow", () => {
    const m = { ...grouped(3), constraints: [{ id: "c", target: "L4.thickness", expr: "L2.thickness" }] };
    const out = writeOut(m, "A", m.repeats![0].id) as WsModel;
    expect(out.layers).toHaveLength(m.layers.length + 4);
    expect(out.repeats).toBeUndefined();
    expect(out.layers.slice(2, 8).map((l) => l.thickness.value)).toEqual([30, 15, 30, 15, 30, 15]);
    expect(new Set(ids(out)).size).toBe(ids(out).length);
    expect(out.constraints[0]).toMatchObject({ target: "L8.thickness", expr: "L2.thickness" });
  });
  it("folds the top roughness into the first period only", () => {
    let m = grouped(2);
    const g = m.repeats![0].id;
    m = patchTopInterface(setTopInterface(m, "A", g, true), "A", g, { value: 11 });
    const out = writeOut(m, "A", g) as WsModel;
    expect(out.layers.map((l) => l.roughness.value).slice(2, 6)).toEqual([11, 5, 5, 5]);
  });
  it("refuses past the row limit with a sentence", () => {
    const m = grouped(MAX_WRITE_OUT_ROWS);
    expect(writeOut(m, "A", m.repeats![0].id)).toMatch(/at most 60/);
  });
});

describe("inserting a superlattice", () => {
  const period = [layer("x", "Ni", 30), layer("y", "Ti", 15)];
  it("goes in after the chosen row as one group, with fresh ids, and shifts constraints", () => {
    const m = { ...makeModel(), constraints: [{ id: "c", target: "L2.thickness", expr: "L1.thickness" }] };
    const r = insertSuperlattice(m, "A", "a", period, 20);
    if (typeof r === "string") throw new Error(r);
    expect(r.model.layers).toHaveLength(m.layers.length + 2);
    expect(spans(r.model)).toEqual([[2, 3, 20]]);
    expect(r.model.constraints[0]).toMatchObject({ target: "L4.thickness", expr: "L1.thickness" });
    expect(new Set(ids(r.model)).size).toBe(ids(r.model).length);
  });
  it("after a row inside another group it goes after that group, never nested", () => {
    const m = grouped();
    const r = insertSuperlattice(m, "A", "a", period, 3);
    if (typeof r === "string") throw new Error(r);
    expect(spans(r.model)).toEqual([[2, 3, 20], [4, 5, 3]]);
    expect(repeatProblems(r.model.layers, r.model.repeats)).toEqual([]);
  });
  it("at most eight groups", () => {
    let m = makeModel();
    for (let k = 0; k < 8; k++) m = (insertSuperlattice(m, "A", "a", period, 2) as { model: WsModel }).model;
    expect(insertSuperlattice(m, "A", "a", period, 2)).toMatch(/at most 8/);
  });
});

describe("a group in the second stack of a mixture", () => {
  it("is held in the mixture and follows its row edits", async () => {
    const { enableMixture } = await import("./reflWsMixtureOps");
    const ops = await import("./reflWsMixtureOps");
    let m = enableMixture(makeModel(), null, "copy");
    const second = m.mixture!.layers;
    const g = groupRows(m, "B", [second[1].id, second[2].id], 4);
    if (typeof g === "string") throw new Error(g);
    m = g.model;
    expect(m.repeats).toBeUndefined();
    expect(m.mixture!.repeats![0].layerIds).toEqual([second[1].id, second[2].id]);
    const added = ops.addSecondLayer(m, second[1].id)!.model;
    expect(added.mixture!.repeats![0].layerIds).toHaveLength(3);
    expect(ops.removeSecondLayer(added, second[1].id).mixture!.repeats![0].layerIds).toHaveLength(2);
  });
});

describe("two groups", () => {
  const two = (): WsModel => {
    const m = makeModel({ layers: ["amb", "a", "b", "c", "d", "sub"].map((id) => layer(id, id, 10)) });
    const one = groupRows(m, "A", ["a", "b"], 5) as { model: WsModel };
    return (groupRows(one.model, "A", ["c", "d"], 7) as { model: WsModel }).model;
  };
  it("one step down or up takes a group past its whole neighbour, never into it", () => {
    const m = two();
    const down = moveGroup(m, "A", m.repeats![0].id, 2);
    expect(ids(down)).toEqual(["amb", "c", "d", "a", "b", "sub"]);
    expect(spans(down)).toEqual([[1, 2, 7], [3, 4, 5]]);
    expect(ids(moveGroup(down, "A", m.repeats![0].id, 2))).toEqual(ids(m));
  });
  it("a layer moved from one group into the middle of the other changes groups", () => {
    const m = reorderLayer(two(), "a", 3);
    expect(ids(m)).toEqual(["amb", "b", "c", "a", "d", "sub"]);
    expect(members(m)).toEqual([["b"], ["c", "a", "d"]]);
  });
});

describe("any run of edits", () => {
  it("leaves every group whole: consecutive film rows, no overlap, nothing to refuse", () => {
    let seed = 7;
    const rnd = (n: number): number => ((seed = (seed * 48271) % 2147483647), seed % n);
    for (let run = 0; run < 150; run++) {
      let m = grouped();
      const log: string[] = [];
      for (let step = 0; step < 25; step++) {
        const at = rnd(m.layers.length);
        const id = m.layers[at].id;
        const groups = m.repeats ?? [];
        const g = groups.length ? groups[rnd(groups.length)].id : "";
        const op = rnd(6);
        log.push(`${op}@${at}`);
        if (op === 0) m = insertLayer(m, id)?.model ?? m;
        else if (op === 1) m = deleteLayer(m, id);
        else if (op === 2) m = reorderLayer(m, id, rnd(m.layers.length));
        else if (op === 3 && g) m = moveGroup(m, "A", g, rnd(m.layers.length));
        else if (op === 4) {
          const r = groupRows(m, "A", m.layers.slice(at, at + 1 + rnd(3)).map((l) => l.id), 3);
          if (typeof r !== "string") m = r.model;
        } else if (op === 5) {
          const r = insertSuperlattice(m, "A", id, [layer("x", "X", 10), layer("y", "Y", 10)], 4);
          if (typeof r !== "string") m = r.model;
        }
        expect(repeatProblems(m.layers, m.repeats), log.join(" ")).toEqual([]);
        expect(new Set(ids(m)).size, "row ids stay unique").toBe(m.layers.length);
      }
    }
  });
});
