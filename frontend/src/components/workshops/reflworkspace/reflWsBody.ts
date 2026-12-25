// Reflectometry workspace: the request a fit takes, built once. The run and the live preview send the SAME body
// (parameters, graded layers, repeats, each channel's sample and spin, weighting), so what the preview draws is what a
// fit started from these values would start from. Pure.

import type { ReflFitChannel, ReflFitRequest } from "../../../lib/api/reflectivity";
import type { Weighting } from "../reflectivity/reflFitData";

/** The compiled request without its measured points: parameters, graded, repeats, and each channel's sample. */
export interface WsChannelTemplate {
  stack?: string | null;
  /** The names of the data set's own scale, background, angle offset and broadening; absent = the default names. */
  scale?: string;
  background?: string;
  theta_offset?: string;
  sample_broadening?: string;
  angular_divergence?: number;
  /** The channel uses the angle offset or the sample broadening: it needs its wavelength (set from the data set, not here). */
  wavelength?: true;
  /** The name the user gave the data set (absent for a name nobody chose): the curve is labelled with it. */
  setName?: string;
}

/** The names the template's channels are labelled with: the user's own name of the data set, else null (the file's name). */
export const setNamesOf = (request: Pick<WsRequestTemplate, "channels">): (string | null)[] => (request.channels ?? []).map((c) => c.setName ?? null);

/** Which channels of a template need their wavelength put on them. */
export const wantsWavelength = (request: Pick<WsRequestTemplate, "channels">): boolean[] => (request.channels ?? []).map((c) => c.wavelength === true);
export type WsRequestTemplate = Omit<ReflFitRequest, "channels" | "weighting"> & { channels?: WsChannelTemplate[] };

/** The template's channel `i` sample ("S2".."S8"), or null for the primary. */
export function channelStacks(request: Pick<WsRequestTemplate, "channels">): (string | null)[] {
  return (request.channels ?? []).map((c) => c.stack ?? null);
}

/** What of the template's channels a result depends on besides the parameter table: each channel's sample, and the beam
 *  divergence of a channel that uses an instrument value. With no such channel it is the samples alone. */
export function channelSettings(request: Pick<WsRequestTemplate, "channels">): unknown {
  const divergence = (request.channels ?? []).map((c) => (c.wavelength ? (c.angular_divergence ?? null) : null));
  const stacks = channelStacks(request);
  return divergence.some((d) => d !== null) ? [stacks, divergence] : stacks;
}

/** A fit's request body: the template laid over the measured channels (in `request.channels` order). */
export function wsFitBody(request: WsRequestTemplate, built: { channel: ReflFitChannel }[], weighting: Weighting): ReflFitRequest {
  const { channels: _templates, ...rest } = request;
  const stacks = channelStacks(request);
  return {
    ...rest,
    channels: built.map((b, i) => {
      const { stack: _stack, wavelength: _wl, setName: _name, ...own } = request.channels?.[i] ?? {};
      return { ...b.channel, ...(stacks[i] ? { stack: stacks[i] } : {}), ...own };
    }),
    weighting,
  } as ReflFitRequest;
}
