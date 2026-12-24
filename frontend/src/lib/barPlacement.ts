// Where a window's toolbar is drawn (GUI redesign step 4.1). In the window layout one fixed Action bar under the menu
// bar carries it, so the window provides its layout ref here and draws none of its own. Null, the default, keeps the
// toolbar inside: the classic layout, and a window shown as a desktop window of its own (the bar is not on that screen).

import { createContext, useContext } from "react";

export const BarWindow = createContext<string | null>(null);

/** Is this window's toolbar in the Action bar? */
export const useInBar = (): boolean => useContext(BarWindow) !== null;

/** Room above the plot for the toolbar that floats over it where there is no Action bar, px. */
export const PLOT_DOCK_INSET = 60;
export const usePlotInsetTop = (): number | undefined => (useInBar() ? undefined : PLOT_DOCK_INSET);
