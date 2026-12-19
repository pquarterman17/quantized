// Which channels a tool offers or defaults as a FIT's Y. An error column is not a curve: the plot never draws one as its own
// series (`errorRoleViewDefaults` seeds every error column into `hiddenChannels`), so a fit that defaulted to the first of
// `effectiveChannels` would fit X_err, a curve the user cannot see. This is that same rule, read from the dataset (its error
// roles, "Set As" designations and `error_channels` hint, the sources `errorRoleViewDefaults` uses), so every fit input shares it.
// An error column the user names in `yKeys` stays selectable: only the DEFAULT drops it.

import { defaultErrKeys } from "./errorbars";
import { effectiveDesignations } from "./columnmeta";
import { figureSeedErrorBindings } from "./errorRoles";
import { effectiveChannels } from "./plotdata";
import type { Dataset } from "./types";

type Probe = Pick<Dataset, "data" | "errorRoles" | "columnDesignations" | "channelRoles">;

/** Every channel the dataset binds, designates or hints as an error column (X or Y, symmetric or one side). */
export function errorBoundChannels(ds: Pick<Dataset, "data" | "errorRoles" | "columnDesignations">): ReadonlySet<number> {
  const out = new Set<number>();
  for (const b of figureSeedErrorBindings(ds)) out.add(b.channel);
  for (const e of Object.values(defaultErrKeys(ds.data, ds.columnDesignations))) out.add(e);
  effectiveDesignations(ds.data, ds.columnDesignations).forEach((g, i) => {
    if (g === "Y-error" || g === "X-error") out.add(i);
  });
  return out;
}

/** The channels a fit takes by default, in plot order: `effectiveChannels` without the error columns, unless the user picked
 *  `yKeys` themselves (a deliberate pick of an error column stands). */
export function fitCandidateChannels(
  ds: Probe,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
): number[] {
  const channels = effectiveChannels(ds.data, yKeys, xKey, ds.channelRoles, seriesOrder);
  if (yKeys !== null) return channels;
  const err = errorBoundChannels(ds);
  return err.size === 0 ? channels : channels.filter((c) => !err.has(c));
}
