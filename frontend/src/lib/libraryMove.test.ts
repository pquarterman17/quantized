// The move planner's promise: what the insertion line says is what the drop
// does. Checked for every subject over every row and zone of a mixed library by
// rebuilding the hierarchy from the written state.

import { describe, expect, it } from "vitest";

import { hierarchyOf, planMove, type DragSubject, type MoveState, type MoveTarget } from "./libraryMove";
import type { LibraryHierarchy, LibraryNode, LibraryNodeKey } from "./libraryHierarchy";
import type { Dataset } from "./types";

const ds = (id: string, workbookId?: string, folderId?: string): Dataset => ({
  id,
  name: id,
  data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} },
  ...(workbookId ? { workbookId } : {}),
  ...(folderId ? { folderId } : {}),
});

// root: F1 (holding W1 and the sub-folder F3), W2 (two sheets), W3, the empty
// folders E1 and E2.
const state = (): MoveState => ({
  folders: [
    { id: "F1", name: "F1", parentId: null, order: 0 },
    { id: "F3", name: "F3", parentId: "F1", order: 0 },
    { id: "E1", name: "E1", parentId: null, order: 1 },
    { id: "E2", name: "E2", parentId: null, order: 2 },
  ],
  workbooks: [
    { id: "W1", name: "W1", folderId: "F1" },
    { id: "W4", name: "W4", folderId: "F1" },
    { id: "W2", name: "W2" },
    { id: "W3", name: "W3" },
  ],
  datasets: [ds("a", "W1", "F1"), ds("d", "W4", "F1"), ds("b1", "W2"), ds("b2", "W2"), ds("c", "W3")],
});

const apply = (s: MoveState, subject: DragSubject, target: MoveTarget) => {
  const plan = planMove(s, hierarchyOf(s), subject, target);
  return { plan, next: plan?.patch ? { ...s, ...plan.patch } : s };
};
const kids = (h: LibraryHierarchy, parent: LibraryNodeKey | null): LibraryNodeKey[] =>
  (parent ? h.byKey.get(parent)!.children : h.roots).map((n) => n.key);
const all = (h: LibraryHierarchy): LibraryNode[] => [...h.byKey.values()];

describe("planMove: the drop does what the line says", () => {
  const s = state();
  const h = hierarchyOf(s);
  const subjects: DragSubject[] = [
    ...s.folders.map((f): DragSubject => ({ kind: "folder", id: f.id })),
    ...s.workbooks.map((w): DragSubject => ({ kind: "workbook", id: w.id })),
    ...s.datasets.map((d): DragSubject => ({ kind: "dataset", id: d.id })),
    { kind: "dataset", id: "a", ids: ["a", "c"] },
    { kind: "dataset", id: "b1", ids: ["b1", "b2", "c"] },
  ];

  it("holds for every subject, row and zone", () => {
    let moves = 0;
    for (const subject of subjects) {
      for (const node of all(h)) {
        for (const zone of ["above", "below", "into"] as const) {
          const { plan, next } = apply(s, subject, { key: node.key, zone });
          if (!plan?.patch) continue;
          moves += 1;
          const after = hierarchyOf(next);
          const what = `${JSON.stringify(subject)} ${zone} ${node.key}`;
          // Nothing is lost or duplicated.
          expect([...after.byKey.keys()].sort(), what).toEqual([...h.byKey.keys()].sort());
          const movedKeys = subject.kind === "dataset"
            ? (subject.ids ?? [subject.id]).map((id): LibraryNodeKey => {
                const sheet = h.byKey.get(`worksheet:${id}`)!;
                const book = h.byKey.get(sheet.parentKey!)!;
                const whole = book.children.every((c) => (subject.ids ?? [subject.id]).includes(c.entityId));
                return whole && node.kind !== "worksheet" ? book.key : sheet.key;
              })
            : [`${subject.kind}:${subject.id}` as LibraryNodeKey];
          const moved = [...new Set(movedKeys)].filter((k) => !(subject.ids && zone !== "above" && zone !== "below" && k.startsWith("worksheet:")));
          if (zone === "into") {
            for (const k of moved.filter((k) => !k.startsWith("worksheet:"))) expect(after.byKey.get(k)!.parentKey, what).toBe(node.key);
            continue;
          }
          const list = kids(after, after.byKey.get(node.key)!.parentKey);
          const at = list.indexOf(node.key);
          const ordered = moved.filter((k) => list.includes(k)).sort((x, y) => list.indexOf(x) - list.indexOf(y));
          expect(ordered.length, what).toBeGreaterThan(0);
          const slice = zone === "above" ? list.slice(at - ordered.length, at) : list.slice(at + 1, at + 1 + ordered.length);
          expect(slice, what).toEqual(ordered);
        }
      }
    }
    expect(moves).toBeGreaterThan(40);
  });

  it("offers no move that changes nothing", () => {
    expect(apply(s, { kind: "workbook", id: "W2" }, { key: "workbook:W3", zone: "above" }).plan).toBeNull();
    expect(apply(s, { kind: "workbook", id: "W1" }, { key: "folder:F1", zone: "into" }).plan).toBeNull();
    expect(apply(s, { kind: "workbook", id: "W3" }, { key: null }).plan).toBeNull();
    expect(apply(s, { kind: "folder", id: "F1" }, { key: "folder:F3", zone: "into" }).plan).toBeNull(); // its own child
    expect(apply(s, { kind: "folder", id: "F1" }, { key: "workbook:W1", zone: "below" }).plan).toBeNull();
  });

  it("takes a nested workbook out to the end of the top level, with its sheets", () => {
    const { plan, next } = apply(s, { kind: "workbook", id: "W1" }, { key: null });
    expect(plan!.label).toBe("Move to the top level");
    expect(next.workbooks.find((w) => w.id === "W1")!.folderId).toBeUndefined();
    expect(next.datasets.find((d) => d.id === "a")!.folderId).toBeUndefined();
    expect(kids(hierarchyOf(next), null).indexOf("workbook:W1")).toBeGreaterThan(kids(hierarchyOf(next), null).indexOf("workbook:W3"));
  });

  it("names the count, and the sheets that stay with their workbook", () => {
    expect(apply(s, { kind: "dataset", id: "a", ids: ["a", "c"] }, { key: "folder:E1", zone: "into" }).plan!.label).toBe("Move 2 items inside E1");
    expect(apply(s, { kind: "dataset", id: "b1", ids: ["b1", "c"] }, { key: "folder:E1", zone: "into" }).plan!.label).toBe("Move inside E1, 1 sheet stays with its workbook");
    const lone = apply(s, { kind: "dataset", id: "b1" }, { key: "folder:E1", zone: "into" }).plan!;
    expect(lone).toEqual({ patch: null, label: "Sheets stay with their workbook" });
  });

  it("reorders sheets within their workbook only", () => {
    const { plan, next } = apply(s, { kind: "dataset", id: "b2" }, { key: "worksheet:b1", zone: "above" });
    expect(plan!.label).toBe("Place before b1");
    expect(kids(hierarchyOf(next), "workbook:W2")).toEqual(["worksheet:b2", "worksheet:b1"]);
    expect(apply(s, { kind: "dataset", id: "a" }, { key: "worksheet:b1", zone: "above" }).plan).toBeNull();
  });
});

describe("planMove: defects found in review", () => {
  const s = state();
  const plan = (subject: DragSubject, target: MoveTarget, shown?: Set<LibraryNodeKey>) => planMove(s, hierarchyOf(s), subject, target, shown);

  it("is no move when only hidden rows would change place", () => {
    const shown = new Set<LibraryNodeKey>(["folder:F1", "workbook:W3", "workbook:W2"]);
    // E1 is hidden: W3 stepping over it changes nothing on screen.
    const books: MoveState = { ...s, datasets: s.datasets.filter((d) => d.workbookId !== "W2") };
    expect(planMove(books, hierarchyOf(books), { kind: "folder", id: "E2" }, { key: "folder:E1", zone: "above" }, new Set(["folder:E2", "folder:F1"]))).toBeNull();
    expect(plan({ kind: "workbook", id: "W3" }, { key: "workbook:W2", zone: "above" }, shown)!.patch).not.toBeNull();
  });

  it("reorders the dataset array with the sheets, so the sheet tabs follow", () => {
    const { next } = apply(s, { kind: "dataset", id: "b2" }, { key: "worksheet:b1", zone: "above" });
    expect(next.datasets.map((d) => d.id)).toEqual(["a", "d", "b2", "b1", "c"]);
  });

  it("offers nothing for a top-level row at the end of the top level", () => {
    expect(plan({ kind: "workbook", id: "W2" }, { key: null })).toBeNull();
  });

  it("says a row is leaving its folder", () => {
    expect(plan({ kind: "workbook", id: "W1" }, { key: "workbook:W2", zone: "below" })!.label).toBe("Move to the top level: after W2");
  });

  it("says why an empty item cannot sit among the data", () => {
    expect(plan({ kind: "folder", id: "E1" }, { key: "workbook:W2", zone: "above" })).toEqual({ patch: null, label: "An empty folder or workbook has no place among the data" });
  });

  it("reads each dataset a fixed number of times, however many rows are dragged", () => {
    // A drag asks for a plan on every pointer step: the work must not grow with rows x dragged rows.
    const readsFor = (n: number): number => {
      let reads = 0;
      const datasets = Array.from({ length: n }, (_, i) => {
        const d = ds(`d${i}`);
        return Object.defineProperty(d, "workbookId", { enumerable: true, get: () => ((reads += 1), `w${i}`) });
      });
      const big: MoveState = { folders: [], workbooks: datasets.map((_, i) => ({ id: `w${i}`, name: `w${i}` })), datasets };
      const h = hierarchyOf(big);
      const ids = datasets.filter((_, i) => i % 2 === 0).map((d) => d.id);
      reads = 0;
      expect(planMove(big, h, { kind: "dataset", id: "d0", ids }, { key: "workbook:w1", zone: "above" })!.patch).not.toBeNull();
      return reads / n;
    };
    expect(readsFor(400)).toBeLessThanOrEqual(readsFor(50) + 1);
  });
});
