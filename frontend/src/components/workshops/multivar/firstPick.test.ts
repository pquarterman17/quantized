// A pick made between the first paint and the mount effects must survive. A layout effect runs before every passive effect, so
// it stands for that first click and the order is forced, not waited for.
import { act, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { beforeEach, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useCluster } from "./cluster/useCluster";
import { useMultivarExt } from "./ext/useMultivarExt";
import { useMultivar } from "./useMultivar";

const x = [1, 2, 3, 4, 5, 6];
const sheet = (id: string): Dataset => ({
  id, name: id, data: { time: x, values: x.map((v) => [v, (v * 7) % 5, 2 * v + 1]), labels: ["a", "b", "conc"], units: ["", "", ""], metadata: {} },
});

beforeEach(() => useApp.setState({ datasets: [sheet("d1"), sheet("d2")], activeId: "d1" }));

it("keeps the first response, cluster and column picks, and still resets them for another worksheet", () => {
  const { result } = renderHook(() => {
    const m = useMultivar();
    const ext = useMultivarExt(m);
    const cluster = useCluster(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the one click, at mount
    useLayoutEffect(() => { ext.patch("pls", { y: [2] }); cluster.patch("kmeans", { k: 5 }); m.toggleColumn(0); }, []);
    return { m, ext, cluster };
  });
  expect(result.current.ext.opts.pls.y).toEqual([2]);
  expect(result.current.cluster.opts.kmeans.k).toBe(5);
  expect(result.current.m.selected).not.toContain(0);
  act(() => useApp.setState({ activeId: "d2" }));
  expect(result.current.ext.opts.pls.y).toEqual([]);
  expect(result.current.cluster.opts.kmeans.k).toBe(3);
  expect(result.current.m.selected).toContain(0);
});
