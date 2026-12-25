// The help topics that are not commands: import formats, Origin and JMP tips,
// Library and window help. One list for the two places that search them, the
// Help dialog's Topics tab and the command palette's "?" mode.

import type { HelpItem } from "./helpContent";
import { IMPORT_FORMATS, formatToHelpItem } from "./importFormats";
import { JMP_TIPS, tipToHelpItem as jmpTipToHelpItem } from "./jmpTips";
import { LIBRARY_HELP_ITEMS } from "./libraryHelp";
import { ORIGIN_TIPS, tipToHelpItem as originTipToHelpItem } from "./originTips";
import { WINDOW_HELP_ITEMS } from "./windowHelp";

export const REFERENCE_HELP_ITEMS: readonly HelpItem[] = [
  ...IMPORT_FORMATS.map(formatToHelpItem),
  ...ORIGIN_TIPS.map(originTipToHelpItem),
  ...JMP_TIPS.map(jmpTipToHelpItem),
  ...LIBRARY_HELP_ITEMS,
  ...WINDOW_HELP_ITEMS,
];
