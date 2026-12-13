// C-795: a daemon's own self, whichever device carries it or none -- what is kept by its personality, put over who it is
// and the day it lives in. MIND: it reads no store and calls no model; api.ts factsOfDaemon gathers what it is given.
import type { SelfFacts } from "./self.js";

/** what is one daemon's and no other's: its care, feelings, dream, bond and memory */
export type OwnLife = Required<Pick<SelfFacts, "life" | "feelings" | "dream" | "friendship" | "yesterday" | "month" | "kept">> & Pick<SelfFacts, "state">;   // T-831: its own State

export function ownFacts(base: SelfFacts, own: OwnLife): SelfFacts {
  return { ...base, ...own };
}
