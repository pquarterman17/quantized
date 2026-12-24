// The palette's "?" mode: help topics (every described command plus the
// reference topics), ranked like commands (lib/paletteRank). Enter
// opens Help on the topic. The reference lists load on first use.

import { useEffect, useMemo, useState } from "react";

import { actionToHelpItem, type HelpItem } from "../../lib/helpContent";
import { rankActions } from "../../lib/paletteRank";
import type { PaletteRow } from "./paletteRows";
import type { Action } from "../../store/commands";
import { openHelpTopic } from "../../store/help";

export function useHelpRows(active: boolean, text: string, actions: readonly Action[]): PaletteRow[] {
  const [reference, setReference] = useState<readonly HelpItem[]>([]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    void import("../../lib/helpIndex").then(
      (m) => live && setReference(m.REFERENCE_HELP_ITEMS),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [active]);
  return useMemo(() => {
    if (!active) return [];
    const commands = actions.filter((a) => a.description && !a.perEntity && !a.id.startsWith("ctx.")).map(actionToHelpItem);
    const topics: Action[] = [...reference, ...commands].map((item) => ({
      id: `help.${item.key}`,
      group: "Help topics",
      label: item.title,
      description: item.detail,
      keywords: item.keywords,
      run: () => openHelpTopic(item.title),
    }));
    return rankActions(topics, text).map(({ a, hits }) => ({ a, hits, group: "Help topics" }));
  }, [active, text, actions, reference]);
}
