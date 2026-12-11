// The Library tree hides Origin data-only books until "Show hidden data" is on (lib/originDataOnly.ts).

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useLibraryHierarchyRows } from "./useLibraryHierarchyRows";

const sheet = (id: string, workbookId: string, meta: Record<string, unknown>): Dataset => ({
  id, name: `sheet ${id}`, workbookId,
  data: { time: [0], values: [[1]], labels: ["D"], units: [""], metadata: meta },
});

const keys = (rows: ReturnType<typeof useLibraryHierarchyRows>) => rows.map((r) => r.node.key);

describe("Library tree and data-only books", () => {
  beforeEach(() => {
    useApp.setState({
      folders: [], expandedFolders: [], expandedWorkbookIds: [], showHiddenData: false,
      workbooks: [{ id: "real", name: "Book1" }, { id: "hid", name: "Book1A" }],
      datasets: [sheet("a", "real", { origin_book: "Book1" }), sheet("h", "hid", { origin_book: "Book1A", origin_data_only: true })],
    } as Partial<ReturnType<typeof useApp.getState>>);
  });

  it("hides the data-only book, then shows it when asked, then hides it again", async () => {
    const { result } = renderHook(() => useLibraryHierarchyRows());
    await waitFor(() => expect(keys(result.current)).not.toContain("worksheet:h"));
    expect(keys(result.current)).toContain("worksheet:a");
    act(() => useApp.setState({ showHiddenData: true }));
    await waitFor(() => expect(keys(result.current)).toContain("worksheet:h"));
    act(() => useApp.setState({ showHiddenData: false }));
    await waitFor(() => expect(keys(result.current)).not.toContain("worksheet:h"));
  });

  it("lists every book when none is data-only", () => {
    useApp.setState({ datasets: [sheet("a", "real", {}), sheet("h", "hid", {})] } as Partial<ReturnType<typeof useApp.getState>>);
    const { result } = renderHook(() => useLibraryHierarchyRows());
    expect(keys(result.current)).toEqual(expect.arrayContaining(["worksheet:a", "worksheet:h"]));
  });
});
