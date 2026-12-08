// C-795: the companion answered, and the answer was NO -- what it said, with its status and, where it gave one, its code
// (a chat's "home", "gone", "quiet"), so a screen can tell one NO from another. Plain code, tested in server/test/chatturns.test.ts.
export class Refused extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
export function refusal(status: number, j: { error?: string; code?: string } | null | undefined): Refused {
  // the companion's catch-all: a page this app knows and the companion does not yet -- it runs older code
  if (status === 404 && j?.error === "not found")
    return new Refused("The companion doesn't have this yet. Update it (the hub's deploy), then try again.", status, "old hub");   // DRAFT
  return new Refused(j?.error ?? `the server answered ${status}`, status, j?.code);
}
