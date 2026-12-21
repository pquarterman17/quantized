// Reflectometry workspace: the constraint editor's validator. A candidate
// constraint is tried by compiling the model with it; what it adds to the
// model's own problems is the reason it is refused.

import type { WsModel } from "../../../lib/reflWsModel";
import { compile } from "./reflWsCompile";

export function compileConstraintCheck(model: WsModel, expr: string, target: string): string | null {
  const base = new Set(compile(model).problems);
  const probe: WsModel = {
    ...model,
    constraints: [...model.constraints.filter((c) => c.target !== target), { id: "probe", target, expr }],
  };
  const fresh = compile(probe).problems.filter((p) => !base.has(p));
  return fresh[0] ?? null;
}
