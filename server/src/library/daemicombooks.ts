// C-290: this file runs on the phone too (C-111) -- the app imports it through routes.ts -- so keep it free of Node-only APIs (node:*, fs).
// DAEMONS T-622 to T-625: the four books about the DAEMICOM and its kit -- THE LORE OF THE DAEMICOM, THE DAEMICOM USER
// MANUAL, THE BOOK OF FAMILIARS, THE BOOK OF TALISMANS. In the game they lie beside the bedroom's old console from the
// start, so they are read here by everyone, with no save and no flag. Their text and pictures are the game's (DAEMONS
// docs/lore-of-the-daemicom.md and its three fellows, exported as data/daemicom.json and data/art/<book>_<picture>_<frame>.png;
// their covers <book>_cover.png, unlettered: the game's font is FireRed's). Every word DRAFT.
import json from "../../data/daemicom.json" with { type: "json" };

type Entry = { short: string; title: string; picture: string; frames?: number; caption: string; paragraphs: { text: string; voice: "telling" }[] };
export const DAEMICOM_IDS = ["lore", "daemicom", "familiars", "talismans"] as const;
export type DaemicomBook = { id: (typeof DAEMICOM_IDS)[number]; title: string; subtitle: string; lines: string[]; draft: boolean; cover: string;
                             sections: { label: string; heading: string; entries: Entry[] }[] };
export const readDaemicomBooks = (): { books: DaemicomBook[] } => ({ books: (json as unknown as { books: DaemicomBook[] }).books });
