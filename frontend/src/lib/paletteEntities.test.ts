import { describe, expect, it } from "vitest";

import { useApp } from "../store/useApp";
import { entityActions } from "./paletteEntities";
import type { Dataset } from "./types";

const ds = (id: string, labels: string[], metadata: object) =>
  ({ id, name: id, data: { time: [0, 1], values: [labels.map(() => 1), labels.map(() => 2)], labels, units: labels.map(() => ""), metadata } }) as unknown as Dataset;
const open = (id: string) => entityActions().find((a) => a.id === `entity.dataset.${id}`)!.run();

describe('palette "@" datasets', () => {
  it("opens a 2-D map in the Map view and a 1-D scan in the Plot view", () => {
    useApp.setState({ datasets: [ds("scan", ["m"], {}), ds("map", ["x", "y", "z"], { is2D: true })], activeId: "scan", stageTab: "plot" });
    open("map");
    expect(useApp.getState()).toMatchObject({ activeId: "map", stageTab: "map" });
    useApp.setState({ stageTab: "worksheet" });
    open("scan");
    expect(useApp.getState()).toMatchObject({ activeId: "scan", stageTab: "plot" });
  });
});
