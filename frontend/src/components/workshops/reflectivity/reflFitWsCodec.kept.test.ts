// The values a data set gave up by sharing another's (`kept`, `mixKept`) come back with a saved model: without them
// "separate for each data set" after Restore setup would start from the shared value.

import { expect, it } from "vitest";

import { starterModel } from "../reflworkspace/reflWsModelOps";
import { encodeStored } from "./reflFitCodec";
import { decodeWsModel } from "./reflFitWsCodec";

const p = (value: number) => ({ value, vary: true, min: 0, max: 500 });

it("keeps a layer's and a data set's kept values through a save", () => {
  const m = starterModel([], "neutron");
  m.layers[1].kept = { S2: { thickness: p(123) } };
  m.samples.push({ id: "S2", label: "b", kept: { scale: p(0.9) }, mix: { fraction: p(0.2) }, mixKept: { fraction: p(0.3) } });
  const back = decodeWsModel(JSON.parse(JSON.stringify(encodeStored(m))));
  expect(back.layers[1].kept).toEqual(m.layers[1].kept);
  expect(back.samples[1].kept).toEqual(m.samples[1].kept);
  expect(back.samples[1].mixKept).toEqual(m.samples[1].mixKept);
});

it("drops a kept value it cannot read, not the whole model", () => {
  const m = starterModel([], "neutron");
  m.samples[0].kept = { scale: p(0.9) };
  const stored = JSON.parse(JSON.stringify(encodeStored(m)));
  stored.layers[1].kept = { S2: { thickness: "x" } };
  stored.samples[0].kept = { scale: "x" };
  const back = decodeWsModel(stored);
  expect(back.layers[1].kept).toBeUndefined();
  expect(back.samples[0].kept).toBeUndefined();
});
