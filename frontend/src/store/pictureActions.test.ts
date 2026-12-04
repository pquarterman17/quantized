// "Grey matrix" asks the server (the same luminance code the old grey default used) and says what, if anything, differs from it.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { postJSON } from "../lib/api/http";
import { readPicture } from "../lib/picture";
import type { Dataset } from "../lib/types";
import { greyDifferences, greyMatrix } from "./pictureActions";
import { useApp } from "./useApp";

vi.mock("../lib/api/http", () => ({ postJSON: vi.fn(), postDownload: vi.fn() }));

const pic = (over: Record<string, unknown> = {}) => ({ v: 1, png: "iVBORw0KGgo=", width: 400, height: 300, shownWidth: 400, shownHeight: 300, mode: "RGB", notes: [], x: [0, 400], y: [0, 300], ...over });
const ds = (over: Record<string, unknown> = {}): Dataset => ({ id: "p1", name: "shot.png", data: { time: [0, 1, 2, 3], values: [[0], [0], [0], [0]], labels: ["Z"], units: [""], metadata: { is2D: true, picture: pic(over) } } });
const reply = { time: [0, 1], values: [[0, 0, 5], [1, 0, 6]], labels: ["X", "Y", "Intensity"], units: ["px", "px", ""], metadata: { is2D: true, map_shape: [1, 2], map_grid: "native" } };

beforeEach(() => {
  vi.mocked(postJSON).mockReset();
  useApp.setState({ datasets: [ds()], activeId: "p1", history: [], future: [], status: "", stageTab: "worksheet" });
});

describe("greyMatrix", () => {
  it("sends the stored picture and its limits, adds the server's matrix on the Map tab in one undo step, and says it is the old default's numbers", async () => {
    vi.mocked(postJSON).mockResolvedValueOnce(reply);
    const id = await greyMatrix("p1");
    expect(id).not.toBe(false);
    expect(vi.mocked(postJSON).mock.calls[0]).toEqual(["/api/map-ops/picture-grey", { png: "iVBORw0KGgo=", x: [0, 400], y: [0, 300] }]);
    const added = useApp.getState().datasets.at(-1)!;
    expect(added.data.labels).toEqual(["X", "Y", "Intensity"]);
    expect(added.name).toBe("shot (grey matrix)");
    expect(useApp.getState().stageTab).toBe("map");
    expect(useApp.getState().status).toContain("the same numbers the old grey default gave");
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("names what differs for a reduced or transparent picture", async () => {
    useApp.setState({ datasets: [ds({ shownWidth: 200, shownHeight: 150, notes: ["transparency flattened onto white"] })] });
    vi.mocked(postJSON).mockResolvedValueOnce(reply);
    await greyMatrix("p1");
    const status = useApp.getState().status;
    expect(status).toContain("stored 200 x 150 copy, not the 400 x 300 original");
    expect(status).toContain("flattened onto white");
  });

  it("refuses with the server's reason and adds nothing", async () => {
    vi.mocked(postJSON).mockRejectedValueOnce(new Error("the picture is not a PNG"));
    expect(await greyMatrix("p1")).toBe(false);
    expect(useApp.getState().status).toContain("the picture is not a PNG");
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("greyDifferences is empty for an untouched RGB picture", () => {
    expect(greyDifferences(readPicture(ds().data.metadata)!)).toEqual([]);
  });
});
