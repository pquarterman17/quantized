// What the random sequences do not reach by themselves: named shapes of the switch between the two forms of a second domain, and the ids
// new layers get.

import { describe, expect, it } from "vitest";

import { startDomain } from "../../../lib/reflWsDomain";
import { setOwnValue, setProfileMode } from "../../../lib/reflWsDomainOwn";
import type { WsModel, WsParam } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { decodeWsModel } from "../reflectivity/reflFitWsCodec";
import { loadModel, makeModel } from "./modelPane.testkit";
import { addSecondLayer, enableMixture, patchSecond } from "./reflWsMixtureOps";

const p = (value: number): WsParam => ({ value, vary: false, min: null, max: null });
const st = () => useReflWorkspace.getState();
const m = (): WsModel => st().model as WsModel;
const write = (x: WsModel): void => useReflWorkspace.setState({ model: x });
const second = (): number[] => m().mixture!.layers.map((l) => l.msld.value);

/** Two magnetic films, own magnetic profile. */
function start(): void {
  const x = makeModel();
  loadModel(setProfileMode(startDomain({ ...x, layers: x.layers.map((l, i) => (i === 1 ? { ...l, msld: p(2e-6) } : i === 2 ? { ...l, msld: p(1e-6) } : l)) }), "own").model);
}

describe("switching to the scaled copy and back with nothing typed", () => {
  it.each(["2*B.L1.msld", "2*B.L2.msld", "2*B.Cap.msld"])("keeps every number while a constraint reads a second-domain value (L1.msld = %s)", (expr) => {
    start();
    write({ ...m(), layers: m().layers.map((l, i) => (i === 2 ? { ...l, name: "Cap" } : l)) });
    st().setConstraint({ id: "c1", target: "L1.msld", expr });
    st().updateLayerParam(m().layers[2].id, "msld", { value: 3e-6 });
    const before = structuredClone(m());
    write(setProfileMode(m(), "copy").model);
    write(decodeWsModel(JSON.parse(JSON.stringify(m())))); // saved and reopened in between
    write(setProfileMode(m(), "own").model);
    expect(second()).toEqual(before.mixture!.layers.map((l) => l.msld.value));
    expect(m().mixture!.from).toEqual(before.mixture!.from);
  });
});

describe("the ids of new layers", () => {
  it("stay apart in a hand-entered second stack after a first-stack layer was removed", () => {
    loadModel(makeModel());
    write(enableMixture(m(), null, "bare"));
    st().addLayer(m().layers[0].id);
    st().removeLayer(st().selectedLayerId!);
    const added: string[] = [];
    for (let k = 0; k < 5; k++) {
      const r = addSecondLayer(m(), added.at(-1) ?? m().mixture!.layers[0].id)!;
      write(r.model);
      added.push(r.id);
    }
    expect(new Set(added).size).toBe(5);
    write(patchSecond(m(), added[3], "thickness", { value: 777 }));
    expect(m().mixture!.layers.filter((l) => l.thickness.value === 777).map((l) => l.id)).toEqual([added[3]]);
  });

  it("do not inherit a removed layer's set angle", () => {
    start();
    st().addLayer(m().layers[1].id);
    const id = st().selectedLayerId!;
    st().updateLayerParam(id, "msld", { value: 1e-6 });
    write(setOwnValue(m(), m().layers.findIndex((l) => l.id === id), "mangle", { value: 45 }));
    expect(m().mixture!.turned).toContain(id);
    st().removeLayer(id);
    expect(m().mixture!.turned ?? []).not.toContain(id);
  });
});
