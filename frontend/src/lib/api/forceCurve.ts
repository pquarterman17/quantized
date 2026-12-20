// /api/force-curve wrappers: analyse one AFM force curve, read the calibration a
// file's header holds, and draw its force-distance figure. Lazy-workshop-only, so
// they live in their own sibling (see lib/api.ts's header) and are NOT
// re-exported from it. Shapes come from the generated OpenAPI schema.

import { postDownload, postJSON } from "./http";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type ForceBody = Schemas["ForceRequest"];
export type ForceResult = Schemas["ForceResponse"];
export type ForceBranch = Schemas["ForceBranchResponse"];
export type ForceQuantity = Schemas["ForceQuantityOut"];
export type ForceHeader = Schemas["ForceHeaderResponse"];
export type ForceFigureFormat = "png" | "pdf" | "svg";

export const forceAnalyze = (body: ForceBody): Promise<ForceResult> => postJSON("/api/force-curve/analyze", body);

export const forceHeader = (metadata: Record<string, unknown>): Promise<ForceHeader> =>
  postJSON("/api/force-curve/header", { metadata });

export const forceFigure = (body: ForceBody, fmt: ForceFigureFormat, title: string, filename: string): Promise<void> =>
  postDownload("/api/force-curve/figure", { ...body, fmt, title, filename }, `${filename}.${fmt}`);
