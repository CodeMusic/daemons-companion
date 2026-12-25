// C-837 (the user, 2026-12-25): the four games a device can hold -- each edition as its release or its testing build --
// each with one save of its own. The keys are the Cardputer Zero's (C-395). No node: imports (it runs on the phone).
export const GAMES = ["content", "content-testing", "context", "context-testing"] as const;
export type GameId = (typeof GAMES)[number];
export const isGame = (x: unknown): x is GameId => (GAMES as readonly unknown[]).includes(x);
export const gameId4 = (edition: "CONTENT" | "CONTEXT", testing = false): GameId =>
  `${edition === "CONTENT" ? "content" : "context"}${testing ? "-testing" : ""}` as GameId;
export const isTesting = (g: GameId) => g.endsWith("-testing");
export const editionOf = (g: GameId): "CONTENT" | "CONTEXT" => (g.startsWith("content") ? "CONTENT" : "CONTEXT");
