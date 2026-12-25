// Undo of an edit of the first stack while a second domain is on: the step must hold the state before the edit, whatever
// order the store's subscribers run in. The domain's derivation is part of the write (store/reflWorkspace.ts).

import { describe, expect, it } from "vitest";

import { startDomain } from "../../../lib/reflWsDomain";
import { setProfileMode } from "../../../lib/reflWsDomainOwn";
import type { WsModel } from "../../../lib/reflWsModel";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { loadModel, makeModel } from "./modelPane.testkit";
import { end, undo, useReflUndo } from "./reflWsUndo";

const model = (): WsModel => useReflWorkspace.getState().model as WsModel;

describe("Undo with a second domain on", () => {
  const forms = { copy: (m: WsModel) => m, own: (m: WsModel) => setProfileMode(m, "own").model };
  for (const [form, of] of Object.entries(forms)) {
    it(`takes back a typed thickness (${form})`, () => {
      useReflUndo.setState({ past: [], base: null });
      loadModel(of(startDomain(makeModel())));
      end();
      const before = model();
      useReflWorkspace.getState().updateLayerParam(before.layers[1].id, "thickness", { value: 150 });
      expect(model().mixture?.layers[1].thickness.value).toBe(150);
      end();
      undo();
      expect(model()).toEqual(before);
    });
  }
});
