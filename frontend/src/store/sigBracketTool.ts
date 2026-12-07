// The "Significance bracket" tool: armed from Insert or from a right-click on a group, it takes two clicks on groups of a statistics plot
// (`first` is the group already picked). A plain zustand store, so it is never a module-level map; `lib/sigBracketCommand` arms it.
import { create } from "zustand";

export const useSigBracketTool = create<{ armed: boolean; first: string | null }>(() => ({ armed: false, first: null }));

export const armSigBracket = (first: string | null = null): void => useSigBracketTool.setState({ armed: true, first });
export const disarmSigBracket = (): void => useSigBracketTool.setState({ armed: false, first: null });
