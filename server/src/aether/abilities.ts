// C-290: this file runs on the phone too (C-111) if the app imports it, so keep it free of Node-only APIs (node:*, fs).
// BRAIN: none -- the AETHER's table of what each kind of device can do with it
// C-643 (the user, 2026-11-30, by multiple choice): THE AETHER on every surface -- the app, the site and the devices each
// reach it as their hardware allows: a watch or a Cardputer lists and fetches small files; a phone or a computer uploads
// from its Files, downloads and plays anything. This is that table, said once for docs/AETHER.md and for the hub, which
// reports each device it has heard with its row (`/api/aether/abilities`). Each ability is what the hardware allows
// ("yes", "small": small files only, "no") and whether it is BUILT today, so the table never claims what is only planned.
//
//   LIST    see what is in THE HOARD           FETCH   bring a file to the device       UPLOAD  put a file in from its Files
//   PLAY    play, show or read a file          PLACE   tell where it is (a GNSS)        SOUND   chirp when FIND asks
//   LOST    show a LOST message on its screen
//
// Every word a person reads is DRAFT.

export type Ability = "list" | "fetch" | "upload" | "play" | "place" | "sound" | "lost";
export const ABILITIES: Ability[] = ["list", "fetch", "upload", "play", "place", "sound", "lost"];
export type Can = "yes" | "small" | "no";
export type Surface = { id: string; name: string; kinds: string[]; can: Record<Ability, Can>; built: Ability[]; ticket: string; note: string };

const all = (c: Partial<Record<Ability, Can>>): Record<Ability, Can> => ({ list: "no", fetch: "no", upload: "no", play: "no", place: "no", sound: "no", lost: "no", ...c });
const ANYTHING = { list: "yes", fetch: "yes", upload: "yes", play: "yes" } as const;

export const SURFACES: Surface[] = [
  { id: "app-phone", name: "The app on a phone (iPhone, Android)", kinds: ["iphone-widget"], can: all({ ...ANYTHING, place: "yes", sound: "yes", lost: "yes" }),
    built: ["list", "fetch", "upload", "play"], ticket: "C-596",
    note: "Its Files, its photos and its share sheet. The phone's own place is not told to the hub yet, nor does it sound or show LOST: later." },
  { id: "app-tablet", name: "The app on an iPad or a Mac", kinds: [], can: all(ANYTHING), built: ["list", "fetch", "upload", "play"], ticket: "C-596", note: "As the phone, with room to see more." },
  { id: "site", name: "The site in a browser (THE AETHER's gallery, the companion's site)", kinds: [], can: all(ANYTHING), built: ["list", "fetch", "upload", "play"], ticket: "C-648",
    note: "A file dropped on the page is put in; anything is downloaded and shown." },
  { id: "watch-gnss", name: "A watch with a GNSS (T-Watch Ultra)", kinds: ["t-watch-ultra"], can: all({ list: "small", fetch: "small", play: "small", place: "yes", sound: "yes", lost: "yes" }),
    built: ["place", "sound"], ticket: "C-608", note: "Its fixes put its daemon on FIND MY DAEMON's map; FIND makes it sound. Its files, and LOST on its screen, wait for its firmware." },
  { id: "watch", name: "A watch without one (T-Watch S3)", kinds: ["t-watch-s3"], can: all({ list: "small", fetch: "small", play: "small", sound: "yes", lost: "yes" }),
    built: [], ticket: "C-608", note: "Shown by when it was last heard, with no place on the map. Its firmware does not sound for FIND yet." },
  { id: "handheld-keys", name: "A handheld with a keyboard (Cardputer, T-Deck, T-Embed)", kinds: ["m5-cardputer", "m5-cardputer-adv", "t-deck", "t-embed", "t-embed-cc1101", "t-embed-si4732"],
    can: all({ list: "small", fetch: "small", play: "small", sound: "yes", lost: "yes" }), built: [], ticket: "C-608",
    note: "Lists and fetches small files (a text, a short sound), and asks a file a question by typing. A board with a GNSS fitted tells its place." },
  { id: "handheld", name: "A small handheld or dial (M5StickS3, CoreS3, Fire, M5GO, Dial, T-Display, Kode Dot)",
    kinds: ["m5-sticks3", "m5-stickc-plus", "m5-cores3", "m5-fire", "m5go", "m5-dial", "t-display-pro", "t-display-amoled", "kode-dot"],
    can: all({ list: "small", fetch: "small", play: "small", sound: "yes", lost: "yes" }), built: [], ticket: "C-608", note: "As the handhelds, with fewer keys to ask with." },
  { id: "tab5", name: "A tablet board (M5Stack Tab5)", kinds: ["m5-tab5"], can: all({ list: "yes", fetch: "yes", play: "yes", sound: "yes", lost: "yes" }), built: [], ticket: "C-608",
    note: "A screen big enough to show a picture or a page whole." },
  { id: "linux-board", name: "A Linux board (the Cardputer Zero, GamePi20, Game HAT)", kinds: ["cardputer-zero", "gamepi20", "game-hat"],
    can: all({ ...ANYTHING, upload: "small", sound: "yes", lost: "yes" }), built: [], ticket: "C-607", note: "A real filesystem: fetches and plays anything it has room for." },
  { id: "box3", name: "The ESP32-S3-BOX-3 (through Home Assistant)", kinds: ["esp32-s3-box-3"], can: all({ play: "small", sound: "yes" }), built: [], ticket: "C-643",
    note: "Speaks and plays a short sound; it has no screen of ours." },
];

/** the row for a device by its kind (its id without the last six hex digits); none for a kind not in the table */
export function surfaceOf(kind: string): Surface | null { return SURFACES.find((s) => s.kinds.includes(kind)) ?? null; }
/** a device as the hub reports it: its name, kind, and what it can do and does today */
export function abilitiesOf(d: { id: string; kind: string; name: string }) {
  const s = surfaceOf(d.kind);
  return { id: d.id, name: d.name, kind: d.kind, surface: s?.id ?? null, can: s?.can ?? all({}), built: s?.built ?? [], ticket: s?.ticket ?? null };
}
