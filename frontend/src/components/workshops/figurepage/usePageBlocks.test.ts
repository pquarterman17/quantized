// The session actions for blocks and spans (usePageBlocks): where a block lands, a refused span, Refresh from the source layer.

import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PageSlot } from "../../../lib/figurepageActions";
import { sanitizePageBlock, tableRevision } from "../../../lib/pageBlock";
import { useApp } from "../../../store/useApp";
import { specimenTable, SPECIMEN_LAYER } from "./pageMixedContent.testkit";
import { usePageBlocks } from "./usePageBlocks";
import type { PageSessionApi } from "./usePageSession";

const empty = (): PageSlot => ({ source: null, label: null, title: null });
const setStatus = vi.fn();

function session(initial: PageSlot[], rows = 2, cols = 3) {
  return renderHook(() => {
    const [slots, setSlots] = useState(initial);
    const [selected, setSelected] = useState<number | null>(null);
    // the session's `edit`, over plain state: the block actions only read `slots` and write them back
    const edit: PageSessionApi["edit"] = (_label, _key, change) => setSlots((prev) => change({} as never, prev).slots ?? prev);
    return { slots, selected, blocks: usePageBlocks(slots, edit, rows, cols, selected, setSelected, setStatus) };
  });
}

beforeEach(() => {
  setStatus.mockReset();
  useApp.setState({ plotWindows: [], layers: [] } as never);
});

describe("usePageBlocks", () => {
  it("adds a block to the first free slot, skipping a slot a span covers, and selects it", () => {
    const grid = [{ ...empty(), source: { kind: "figure" as const, id: "f", name: "f" }, span: { rows: 1, cols: 3 } }, empty(), empty(), empty(), empty(), empty()];
    const { result } = session(grid);
    act(() => result.current.blocks.addBlock(specimenTable()));
    expect(result.current.selected).toBe(3);
    expect(result.current.slots[3].source).toMatchObject({ kind: "block", name: "Rocking curve table" });
    expect(sanitizePageBlock(result.current.slots[3].block)).toEqual(specimenTable());
  });

  it("says the page is full instead of replacing a panel", () => {
    const full = Array.from({ length: 6 }, () => ({ ...empty(), source: { kind: "figure" as const, id: "f", name: "f" } }));
    const { result } = session(full);
    act(() => result.current.blocks.addBlock(specimenTable()));
    expect(setStatus).toHaveBeenCalledWith(expect.stringMatching(/every slot is full/));
    expect(result.current.slots.filter((s) => s.block)).toHaveLength(0);
  });

  it("sets a span, and refuses one that covers a panel, with the reason", () => {
    const grid = [empty(), { ...empty(), source: { kind: "figure" as const, id: "f", name: "f" } }, empty(), empty(), empty(), empty()];
    const { result } = session(grid);
    act(() => result.current.blocks.setSpan(0, 1, 2));
    expect(result.current.slots[0].span).toBeUndefined();
    expect(setStatus).toHaveBeenCalledWith(expect.stringMatching(/cover another panel/), "danger");
    act(() => result.current.blocks.setSpan(3, 1, 3));
    expect(result.current.slots[3].span).toEqual({ rows: 1, cols: 3 });
    act(() => result.current.blocks.setSpan(3, 1, 1));
    expect(result.current.slots[3].span).toBeUndefined();
  });

  it("refreshes a table snapshot from its edited source layer, keeping its slot, and leaves a gone source alone", () => {
    const block = specimenTable();
    const slot = { ...empty(), source: { kind: "block" as const, id: block.id, name: block.name }, block: block as unknown as Record<string, unknown> };
    const edited = { ...SPECIMEN_LAYER, rows: SPECIMEN_LAYER.rows.map((r, i) => (i === 1 ? [r[0], "9.99"] : r)) };
    useApp.setState({ plotWindows: [{ id: "win-1", kind: "plot", title: "Rocking curve", datasetId: null, view: { layers: [edited] } }], focusedWindowId: null } as never);
    const { result } = session([slot, empty()]);
    act(() => result.current.blocks.refreshBlock(0));
    const back = sanitizePageBlock(result.current.slots[0].block);
    expect(back?.kind === "table" && back.rows[1][1]).toBe("9.99");
    expect(back?.source.revision).toBe(tableRevision(edited.rows, true));
    expect(back?.id).toBe(block.id);
    useApp.setState({ plotWindows: [] } as never);
    act(() => result.current.blocks.refreshBlock(0));
    expect(setStatus).toHaveBeenCalledWith(expect.stringMatching(/source table is gone/), "danger");
  });
});
