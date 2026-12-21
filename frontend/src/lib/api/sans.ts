// /api/sans wrappers: Guinier, power-law / Porod and derived small-angle plots.
// Lazy-workshop-only (see lib/api.ts's header), so NOT re-exported from it.
// Shapes come from the generated OpenAPI schema, never hand-copied.

import { postJSON } from "./http";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type GuinierBody = Schemas["GuinierRequest"];
export type GuinierResult = Schemas["GuinierResult"];
export type PowerLawBody = Schemas["PowerLawRequest"];
export type PowerLawResult = Schemas["PowerLawResult"];
export type ModelFitBody = Schemas["ModelFitRequest"];
export type ModelFitResult = Schemas["ModelFitResult"];
export type SansTransformBody = Schemas["TransformRequest"];
export type SansTransformResult = Schemas["TransformResult"];

export const sansGuinier = (body: GuinierBody): Promise<GuinierResult> => postJSON("/api/sans/guinier", body);

export const sansPowerLaw = (body: PowerLawBody): Promise<PowerLawResult> => postJSON("/api/sans/power-law", body);

export const sansTransform = (body: SansTransformBody): Promise<SansTransformResult> =>
  postJSON("/api/sans/transform", body);

export const sansModelFit = (body: ModelFitBody): Promise<ModelFitResult> => postJSON("/api/sans/model-fit", body);
