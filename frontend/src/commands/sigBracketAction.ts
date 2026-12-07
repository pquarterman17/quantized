// Insert > Significance bracket (plan item 53, S25). The body is lazy: the first use loads `lib/sigBracketCommand`.
import type { Action } from "../store/commands";
import { onLoadFailure, runLazy } from "./fileCommands";

export const sigBracketAction: Action = {
  id: "insert-sig-bracket",
  group: "Insert",
  label: "Significance bracket",
  run: () => void runLazy("Loading brackets…", () => import("../lib/sigBracketCommand")).then((m) => m.insertSigBracket(), onLoadFailure),
};
