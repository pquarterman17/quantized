// Importing this module for its effect starts loading the bodies in
// store/moreActionsRun.ts without holding the importing chunk back (bundle diet
// slice 39), so the first click on one of those actions finds them in.
import { warmMoreActions } from "./moreActionsLazy";

void warmMoreActions();
