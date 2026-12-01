// C-290: this file runs on the phone too (C-111) -- the app imports it, directly or through another file -- so keep it free of Node-only APIs (node:*, fs).
// C-633 (the user, 2026-11-30): STORYBOOK -- StoryForge (CodeMusic/Storybook) inside DAEMONS, shaped by the daemon. You
// choose a kind of story (a bedtime story, a thriller, ...) or type your own; the daemon and its memories (THE MUSE: its
// persona of the day, last night's dream, a thread of its person's journal, never quoted) shape it, as a dream is written
// in its voice. StoryForge's own steps, by the user's choice the same day: a SEED and an OUTLINE first, then a PAGE at a
// time, each with its PICTURE, and NEXT for the one after. The pictures are painted at home on roverbyteseer's ComfyUI,
// in the daemon's own EASEL style (easel.ts), so the memories never leave the house; story.codemusic.ca stays its own site.
//
// This file is MIND: the kinds, the words to the house's mind and the reading of its answers. api.ts joins it to the
// writer and to machine/comfy.ts. Every word DRAFT -- the kinds a reader sees, and the asks no reader sees.

export type StoryKind = { id: string; label: string; line: string; tone: string };

/** The kinds of story, as chips; YOUR OWN is typed. DRAFT. */
export const STORY_KINDS: StoryKind[] = [
  { id: "bedtime", label: "BEDTIME", line: "Soft, slow, and ending in sleep.",
    tone: "a gentle bedtime story: soft and slow, small comforts, nothing frightening, and its last page settles into sleep" },
  { id: "adventure", label: "ADVENTURE", line: "Somewhere new, and a way home.",
    tone: "an adventure: a journey somewhere new, a challenge met with courage and wit, and a way home changed" },
  { id: "mystery", label: "MYSTERY", line: "Something missing, and the clues to it.",
    tone: "a mystery: something puzzling or missing, clues laid fairly on each page, and an answer that makes sense of them" },
  { id: "thriller", label: "THRILLER", line: "Tension page by page, and a release.",
    tone: "a thriller: tension that rises page by page, a danger outwitted rather than fought, and a release at the end" },
  { id: "fable", label: "FABLE", line: "Small animals, and a lesson never said.",
    tone: "a fable: small animals and plain events, with a lesson the reader can find but the story never states" },
  { id: "funny", label: "FUNNY", line: "Mix-ups, and everyone laughing at the end.",
    tone: "a funny story: mix-ups and misunderstandings that grow, warm rather than mean, and everyone laughing at the end" },
  { id: "eerie", label: "EERIE", line: "A strange quiet, never cruel.",
    tone: "an eerie story: a strange quiet, things not quite as they seem, unsettling but never cruel or gory" },
];
export const OWN_KIND = "own";
export const kindOf = (id: string | null | undefined) => STORY_KINDS.find((k) => k.id === id) ?? null;

/** How many pages a story is outlined in; NEXT goes on to the last, which ends it. */
export const STORY_PAGES = 6;
export const STORY_PROMPT_MOST = 300;

// The rules every story is written under: the game's own (Craft rules; nothing personal reaches a page)
const RULES =
  "Every character is an animal or a small creature, never a human. Never write the word demon. Never name a real person, " +
  "never quote the journal you are told about -- only let it colour the story. No emoji.";

// --- the seed and the outline ---
export const SEED_SYSTEM =
  "You are a small creature who tells stories to the one who cares for you. You will be told who you are today and what " +
  "kind of story to tell. Plan the story: its title and what happens on each page, in order, the last page ending it. " +
  `${RULES} Answer with JSON only, no other words: {"title": the story's title, 2 to 7 words, "outline": an array of ` +
  "exactly N short sentences, one for each page, each under 30 words}.";

// A thinker without room keeps the first 1000 characters of what it is asked (tiiny.ts): the persona gives way, never
// the kind or the pages (as paintAsk does)
export const STORY_ASK_MOST = 1000;
const fit = (head: string, persona: string, tail: string) => {
  const room = Math.max(0, STORY_ASK_MOST - head.length - tail.length);
  const who = persona.length > room ? persona.slice(0, Math.max(0, room - 1)).trimEnd() + "…" : persona;
  return `${head}${who}${tail}`;
};

/** What the story is: a kind's tone, or the reader's own words for it. */
export function storyWhat(kind: string, prompt: string): string {
  const k = kindOf(kind), own = prompt.replace(/\s+/g, " ").trim().slice(0, STORY_PROMPT_MOST);
  if (k && own) return `${k.tone}. It should be about: ${own}`;
  if (k) return k.tone;
  return own || STORY_KINDS[0].tone;
}

export function seedAsk(persona: string, kind: string, prompt: string, pages = STORY_PAGES): string {
  return fit("Who you are today:\n", persona,
    `\n\nTell ${storyWhat(kind, prompt)}.\n\nThe outline has exactly ${pages} pages (N = ${pages}).`);
}

export type Seed = { title: string; outline: string[] };

const unthink = (text: string | null | undefined) => String(text ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
const clean = (s: unknown, most: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, most);

/** The mind's plan as a title and one line a page; a mind that would not answer in JSON still gives its lines. */
export function readSeed(text: string | null | undefined, kind: string, prompt: string, pages = STORY_PAGES): Seed {
  const raw = unthink(text);
  let title = "", lines: string[] = [];
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      title = clean(j.title, 60);
      if (Array.isArray(j.outline)) lines = j.outline.map((x: unknown) => clean(typeof x === "string" ? x : (x as { text?: string })?.text, 200));
    } catch { /* below */ }
  }
  if (!lines.filter(Boolean).length) {
    lines = raw.split(/\n+/).map((l) => l.replace(/^\s*(?:page\s*)?\d+[.):-]?\s*/i, "")).map((l) => clean(l, 200))
      .filter((l) => l && !/^[{}[\]]/.test(l) && !/^title\b/i.test(l));
  }
  lines = lines.filter(Boolean).slice(0, pages);
  if (!lines.length) lines = [clean(storyWhat(kind, prompt), 200)];
  return { title: title || storyTitleOf(kind, prompt), outline: lines };
}

export const storyTitleOf = (kind: string, prompt: string) => {
  const w = prompt.replace(/[^\p{L}\p{N}' ]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
  if (w) return w.toUpperCase();
  return `A ${kindOf(kind)?.label ?? "BEDTIME"} STORY`;   // DRAFT
};

// --- a page ---
export const PAGE_SYSTEM =
  "You are a small creature telling a story, one page at a time, to the one who cares for you. You will be told who you " +
  "are today, the story's plan, what has happened so far and which page to tell now. Write only that page, in your own " +
  `voice, as a picture book's page: 60 to 120 words, vivid and simple. ${RULES} Answer with JSON only, no other words: ` +
  "{\"text\": the page's words, \"scene\": one paragraph describing exactly what the page's picture shows for a painter " +
  "to follow, under 60 words, no words or letters in it}.";

export const STORY_SO_FAR_MOST = 360;

/** What a page is told: who it is (giving way first), the plan, the story so far (its last words), and this page. */
export function pageAsk(persona: string, seed: Seed, kind: string, prompt: string, told: string[], page: number): string {
  const n = seed.outline.length, i = Math.max(0, Math.min(page, n - 1));
  const so = told.join(" ").replace(/\s+/g, " ").trim();
  const far = so.length > STORY_SO_FAR_MOST ? "…" + so.slice(so.length - STORY_SO_FAR_MOST + 1) : so;
  const plan = seed.outline.map((l, k) => `${k + 1}. ${l}`).join("\n");
  const last = page >= n - 1 ? " It is the last page: end the story." : "";
  const tail = `\n\nThe story: ${seed.title}, ${clean(storyWhat(kind, prompt), 160)}.\nIts plan:\n${plan}` +
               (far ? `\n\nSo far: ${far}` : "") + `\n\nTell page ${i + 1} of ${n}: ${seed.outline[i]}${last}`;
  return fit("Who you are today:\n", persona, tail);
}

export type Page = { text: string; scene: string };

/** The mind's page as its words and its picture's scene; plain words are the page, and its plan line the scene. */
export function readPage(text: string | null | undefined, line: string): Page {
  const raw = unthink(text);
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      const t = clean(j.text, 1200);
      if (t) return { text: t, scene: clean(j.scene, 500) || clean(line, 500) };
    } catch { /* below */ }
  }
  const t = clean(raw.replace(/^\s*\{?\s*"?text"?\s*:?\s*/i, ""), 1200);
  return { text: t || clean(line, 1200), scene: clean(line, 500) };
}

/** What the image model is told for a page: a picture book's illustration, in the daemon's own painting style. */
export const pictureOf = (scene: string, style: string, palette?: string | null) =>
  `A picture book illustration, ${style}. ${scene}${palette ? ` Its colours: ${palette}.` : ""} ` +
  "Hand-painted, no text, no letters, no signature, no humans.";
