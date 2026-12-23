// Reflectometry workspace: the request template a fit sends, built from a workspace model and what it compiled to. The live run, the
// preview, "Do I need this layer?" and "Compare" all take it from here, so a saved fit ranked later is asked the way it was run:
// each channel in its own stack, with the names of its data set's own scale, background, angle offset and broadening.

import type { WsModel } from "../../../lib/reflWsModel";
import type { Compiled } from "./reflWsCompile";
import type { WsRequestTemplate } from "./reflWsBody";

/** The name the user gave a data set; a name the app made up ("Sample 1", from before data sets had names) is not one. */
export const namedSet = (m: WsModel, id: string): string | null => {
  const label = m.samples.find((s) => s.id === id)?.label.trim();
  return label && !/^Sample \d+$/.test(label) ? label : null;
};

export function requestTemplate(model: WsModel, compiled: Compiled): WsRequestTemplate {
  return {
    parameters: compiled.params as unknown as WsRequestTemplate["parameters"],
    ...(compiled.graded.length ? { graded: compiled.graded as unknown as WsRequestTemplate["graded"] } : {}),
    ...(compiled.repeats.length ? { repeats: compiled.repeats } : {}),
    channels: compiled.channels.map((c) => ({
      stack: c.stack,
      ...(c.names ?? {}),
      ...(c.divergence !== undefined ? { angular_divergence: c.divergence } : {}),
      ...(c.instrument ? { wavelength: true as const } : {}),
      ...(namedSet(model, c.stack ?? "S1") ? { setName: namedSet(model, c.stack ?? "S1") as string } : {}),
    })),
  };
}
