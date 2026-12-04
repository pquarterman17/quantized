// Importing this module for its effect holds the importing chunk back until
// the bodies in store/moreActionsRun.ts are in (bundle diet slice 39). Only the
// chunks that read one of those actions' results on the first call import it.
// A top-level `await` is only allowed in a module no eager module reaches
// (architecture.test.ts), and this one is imported by lazy chunks alone.
import { warmMoreActions } from "./moreActionsLazy";

await warmMoreActions();
