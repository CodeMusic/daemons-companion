// C-277: every book's recording -- the file DAEMONS publishes it as, its title, and how it is read. A new recording needs a
// row here and a page that plays it (<Listen>); server/test/recordings.test.ts holds both to what DAEMONS publishes. Plain
// data, no React Native, so a test can read it; platform/bookFile.ts fetches, opens and keeps them.
export type Recorded = "guide" | "subtle" | "hermetic" | "eudaimon" | "unity" | "textbook"
  | "quick" | "manual" | "companion" | "social" | "tiiny" | "word" | "origin" | "watch" | "glass" | "cardputer" | "kodedot" | "retroid" | "site"
  | "embodied" | "lore" | "daemicom" | "familiars" | "talismans" | "shadow" | "streambook" | "sung";
export const AUDIO = "https://raw.githubusercontent.com/CodeMusic/DAEMONS/main/docs/books/audio/";
// draft: false is a book whose DRAFT is off in DAEMONS (tools/manual.py), so LISTEN does not mark it
export const BOOKS: Record<Recorded, { file: string; title: string; reads: string; sealed?: boolean; draft?: false }> = {
  guide:    { file: "guide", title: "The Programmer's Guide to the Human Mind", reads: "Read aloud in reason's voice, even and unhurried." },   // DRAFT
  subtle:   { file: "the-subtle-layer", title: "The Subtle Layer", reads: "Read aloud in instinct's voice, warm and full." },                 // DRAFT
  hermetic: { file: "the-vault-audio", title: "The Hermetic Layer", reads: "Read aloud low and close, as the night would.", sealed: true },  // DRAFT
  eudaimon: { file: "the-vault-audio-2", title: "The Eudaimon Layer", reads: "Read aloud lighter and slower, as the dawn would.", sealed: true },  // DRAFT
  unity:    { file: "the-vault-audio-3", title: "The Unity Book", reads: "Read aloud in one voice, leaned neither way.", sealed: true },  // DRAFT
  textbook: { file: "principles-of-mind", title: "Principles of Mind", reads: "Read aloud by a professor, grave and warm." },             // DRAFT
  // T-543: each picked by the user from three samples, 2026-11-10
  quick:     { file: "quick-start", title: "Quick Start", reads: "Read aloud slowly and kindly, with time between." },                     // DRAFT
  manual:    { file: "the-players-manual", title: "The Player's Manual", reads: "Read aloud like the voice on the box, clear and keen." },   // DRAFT
  companion: { file: "the-companion", title: "The Companion", reads: "Read aloud as a friend would, warm and encouraging." },               // DRAFT
  social:    { file: "playing-together", title: "Playing Together", reads: "Read aloud by two voices speaking as one." },                  // DRAFT
  tiiny:     { file: "a-bigger-mind", title: "A Bigger Mind", reads: "Read aloud calm and exact, a little like a machine." },             // DRAFT
  word:      { file: "the-old-word", title: "The Old Word", reads: "Read aloud by an elder, slowly, as an old story is." },                // DRAFT
  // C-326: picked by the user from three samples, 2026-11-11 ("A: pocket")
  watch:     { file: "the-watch", title: "The Watch", reads: "Read aloud bright and close, like something you carry." },               // DRAFT
  // C-262: picked by the user from three samples, 2026-11-12 ("A: near"); recorded at DAEMONS 6e54552c
  glass:     { file: "the-glasses", title: "The Glasses", reads: "Read aloud soft and close, a voice in your ear." },               // DRAFT
  // C-393: picked by the user from three samples, 2026-11-16 ("A: tinkerer")
  cardputer: { file: "the-cardputers", title: "The Cardputers", reads: "Read aloud bright and quick, like someone showing you a gadget they love." },   // DRAFT
  // C-442: picked by the user from three samples, 2026-11-21 ("A: lodestone")
  kodedot:   { file: "the-kode-dot", title: "The Kode Dot", reads: "Read aloud low and steady, with a pull to it, like a lodestone." },   // DRAFT
  // C-834: picked by the user from three samples, 2026-12-24 ("Sleigh Santa")
  retroid:   { file: "the-retroid", title: "DAEMONS for Retroid Pocket 5+", reads: "Read aloud by Father Christmas, deep and warm, with the sleigh waiting." },   // DRAFT
  site:      { file: "the-site", title: "The Site", reads: "Read aloud bright and brisk, like a clerk who knows where every ticket is." },   // DRAFT
  // DAEMONS T-634: the DESIGNS shelf's book, picked by the user from three samples, 2026-11-24 ("A: workshop")
  embodied:  { file: "embodied", title: "Embodied", reads: "Read aloud plain and warm, like someone at a bench building the thing they describe." },   // DRAFT
  // DAEMONS T-622 to T-625: the DAEMICOM's four, each picked by the user from three samples, 2026-12-07
  lore:      { file: "the-lore-of-the-daemicom", title: "The Lore of the Daemicom", reads: "Read aloud by the fire, soft and unhurried." },   // DRAFT
  daemicom:  { file: "the-daemicom-user-manual", title: "The Daemicom User Manual", reads: "Read aloud dry and sensible, as a badger would." },   // DRAFT
  familiars: { file: "the-book-of-familiars", title: "The Book of Familiars", reads: "Read aloud close and low, by lamplight." },   // DRAFT
  talismans: { file: "the-book-of-talismans", title: "The Book of Talismans", reads: "Read aloud with every word placed, as a quill would." },   // DRAFT
  // C-474 (DAEMONS T-606): the book of shadows, in the Sorcerer's voice
  shadow:    { file: "the-spell-left-running", title: "The Spell Left Running", reads: "Read aloud by the Sorcerer, low and slow, as a spell is said." },   // DRAFT
  // the STREAM's textbook and the book of every daemon's song, each picked by the user from three samples, 2026-12-20
  streambook: { file: "the-stream", title: "The Stream", reads: "Read aloud by a tutor, steady, as a lesson is given.", draft: false },
  sung:      { file: "sung-into-being", title: "Sung into Being", reads: "Read aloud by the keeper of the songs, and every daemon sings its own verse." },   // DRAFT
  // DAEMONS T-533: the whole book, sealed; its key is on its last page
  origin:    { file: "the-origin-audio", title: "The Origin of a Daemon", reads: "Read aloud in its teller's own voice, the whole before it branched.", sealed: true },  // DRAFT
};
