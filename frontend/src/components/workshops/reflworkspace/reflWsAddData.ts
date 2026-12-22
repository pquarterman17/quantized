// Reflectometry workspace: what "Add data set" binds next. Pure: no React, no store.
//
// A file with one cross section per file (refl1d's .datA to .datD) states its spin, so the next row is the next such
// file that is not bound yet, with the spin that file states. Anything else gives the last row's columns again with the
// opposite spin (the two cross sections of one file, or a second curve the user then picks).

import type { Dataset } from "../../../lib/types";
import type { WsData } from "./reflWsTypes";
import { defaultChannels, type ChannelBinding, type Spin } from "../reflectivity/reflFitData";
import { declaredSpin } from "../reflectivity/reflSpinGuard";

const OTHER_SPIN: Record<Exclude<Spin, "none">, Spin> = { "+": "-", "-": "+", "+-": "-+", "-+": "+-" };

/** True for a file whose ONE curve has a declared spin (the dataset says so, not a column name). */
const oneSection = (ds: Dataset | undefined): boolean => !!ds && !ds.pending && declaredSpin(ds.data.metadata, "") !== null;

export function addedData(data: readonly WsData[], datasets: readonly Dataset[]): WsData[] {
  const last = data[data.length - 1];
  if (!last) return [...data];
  const spin = last.channel.spin === "none" ? "+" : last.channel.spin;
  const file = datasets.find((d) => d.id === last.channel.datasetId);
  if (oneSection(file)) {
    const bound = new Set(data.map((d) => d.channel.datasetId));
    const shape = JSON.stringify(file?.data.labels);
    const next = datasets.find((d) => !bound.has(d.id) && oneSection(d) && JSON.stringify(d.data.labels) === shape);
    const channel = next && defaultChannels(next)[0];
    // A spin-flip file of unstated order comes unpolarised: the pane then asks for +- or -+.
    if (channel) return [...data, { sample: last.sample, channel }];
  }
  const head = data.map((d, k) => (k === data.length - 1 ? { ...d, channel: { ...d.channel, spin } } : d));
  const channel: ChannelBinding = { ...last.channel, spin: OTHER_SPIN[spin as Exclude<Spin, "none">] };
  return [...head, { sample: last.sample, channel }];
}
