// Importing this module for its effect holds the importing chunk back until
// the figure lifecycle bodies (store/figureLifecycleRun.ts) are in (bundle
// diet slice 36). Only the chunks that read one of those actions' results on
// the first call import it: the Publication Preview opener (lib/exportFigureView.ts),
// the Graph Builder, the figure builder and the Figure Page hooks. A top-level
// `await` is only allowed in a module no eager module reaches
// (architecture.test.ts), and this one is imported by lazy chunks alone.
import { warmFigureLifecycle } from "./figureLifecycleLazy";
// Slice 39: the Graph Builder (lib/plotSpecFigure.ts) and the Figure Page also read results of the saved-graph and
// figure-page actions (store/moreActionsRun.ts), so the same hold-back covers those bodies.
import "./moreActionsReady";

await warmFigureLifecycle();
