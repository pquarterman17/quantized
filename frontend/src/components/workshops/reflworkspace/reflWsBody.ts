// Reflectometry workspace: the request a fit takes, built once. The run and the live preview send the SAME body
// (parameters, graded layers, repeats, each channel's sample and spin, weighting), so what the preview draws is what a
// fit started from these values would start from. Pure.

import type { ReflFitChannel, ReflFitRequest } from "../../../lib/api/reflectivity";
import type { Weighting } from "../reflectivity/reflFitData";

/** The compiled request without its measured points: parameters, graded, repeats, and each channel's sample. */
export type WsRequestTemplate = Omit<ReflFitRequest, "channels" | "weighting"> & { channels?: { stack?: string | null }[] };

/** The template's channel `i` sample ("S2".."S8"), or null for the primary. */
export function channelStacks(request: Pick<WsRequestTemplate, "channels">): (string | null)[] {
  return (request.channels ?? []).map((c) => c.stack ?? null);
}

/** A fit's request body: the template laid over the measured channels (in `request.channels` order). */
export function wsFitBody(request: WsRequestTemplate, built: { channel: ReflFitChannel }[], weighting: Weighting): ReflFitRequest {
  const { channels: _templates, ...rest } = request;
  const stacks = channelStacks(request);
  return {
    ...rest,
    channels: built.map((b, i) => (stacks[i] ? { ...b.channel, stack: stacks[i] } : b.channel)),
    weighting,
  } as ReflFitRequest;
}
