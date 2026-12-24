// C-633 (the user, 2026-11-30: StoryForge "inside the DAEMONS app"): STORYBOOK. Choose a kind of story -- a bedtime
// story, a thriller, ... -- or type your own, and the daemon you carry tells it (the hub: POST /api/story, its persona of
// the day and its memories, as a dream is written in its voice): page 1 is words and a picture, painted at home in its
// own EASEL style; NEXT writes page 2 and paints a new picture, and so on to THE END. Every story is kept below, to read
// again. Shown in the LIBRARY and in THE STUDIO (ROUTINES). Leaving does not stop a page: it is there when it is done.
// Every word DRAFT.
import { useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { api } from "../platform/net";
import { Action, Art, Card, Entry, Eyebrow, Small } from "../shared/ui/ui";

const WORDS = {   // DRAFT
  eyebrow: "STORYBOOK", lead: (n: string) => `Choose a kind of story, or say your own, and ${n} tells it -- a page and a picture at a time.`,
  own: "YOUR OWN", about: "What should it be about? (optional)", aboutOwn: "What should the story be about?", tell: "TELL IT",
  planning: (n: string) => `${n} is thinking of a story…`, writing: (n: string) => `${n} is telling the page…`,
  painting: (n: string) => `${n} is painting the page…`, failed: "The page would not come this time.", again: "TRY AGAIN",
  next: "NEXT ›", prev: "‹ BACK", end: "THE END", page: (i: number, n: number) => `PAGE ${i} OF ${n}`, shelf: "YOUR STORIES",
  empty: "No stories yet. Choose a kind above.", forget: "PUT IT AWAY", close: "‹ ALL STORIES", noDaemon: "Carry a daemon for it to tell you a story.",
};
// the kinds, as the hub has them (server/src/library/storybook.ts STORY_KINDS)
const KINDS = [
  { id: "bedtime", label: "BEDTIME" }, { id: "adventure", label: "ADVENTURE" }, { id: "mystery", label: "MYSTERY" },
  { id: "thriller", label: "THRILLER" }, { id: "fable", label: "FABLE" }, { id: "funny", label: "FUNNY" }, { id: "eerie", label: "EERIE" },
];
const OWN = "own";
const PAPER = { page: "#f6efdf", ink: "#3b2f22", rule: "#cbb994", faint: "#8a7a62" };

type StoryPage = { text: string; scene: string; state: "writing" | "painting" | "done" | "failed"; error?: string };
export type Story = { id: string; at: string; personality: number; nickname: string; kind: string; prompt: string; title: string;
                      outline: string[]; pages: StoryPage[]; state: "planning" | "ready" | "failed"; error?: string };

const busy = (s: Story | null) => !!s && (s.state === "planning" || s.pages.some((p) => p.state === "writing" || p.state === "painting"));

function Chip({ label, on, onPress, ink }: { label: string; on: boolean; onPress: () => void; ink: string }) {
  return (
    <YStack paddingHorizontal={12} paddingVertical={7} borderRadius={16} borderWidth={1} borderColor={on ? ink : "$color6"}
            backgroundColor={on ? ink : "transparent"} cursor="pointer" role="button" aria-pressed={on} onPress={onPress}
            pressStyle={{ opacity: 0.8 }}>
      <Text fontFamily="$mono" fontSize={12} letterSpacing={1.5} fontWeight="700" color={on ? "#fbfaf6" : "$color11"}>{label}</Text>
    </YStack>
  );
}

// --- one story open: its page, the picture above the words, BACK and NEXT ---
function Reader({ s, at, setAt, name, ink, width, onNext, onForget, onClose }:
  { s: Story; at: number; setAt: (n: number) => void; name: string; ink: string; width: number;
    onNext: () => void; onForget: () => void; onClose: () => void }) {
  const n = s.outline.length || 1, p = s.pages[at] ?? null, told = s.pages.length;
  const size = Math.min(width, 512);
  const lastTold = at === told - 1, last = at === n - 1;
  const status = s.state === "planning" ? WORDS.planning(name) : p?.state === "writing" ? WORDS.writing(name)
               : p?.state === "painting" ? WORDS.painting(name) : "";
  return (
    <YStack gap={12}>
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color="$color12" cursor="pointer" role="link" onPress={onClose}>{WORDS.close}</Text>
      <YStack backgroundColor={PAPER.page} borderRadius={8} padding={16} gap={12} alignItems="center"
              borderWidth={1} borderColor={PAPER.rule}>
        <Text fontFamily="$mono" fontSize={16} letterSpacing={1.5} fontWeight="800" color={PAPER.ink} textAlign="center">{s.title || "…"}</Text>
        {s.state !== "planning" ? <Text fontFamily="$mono" fontSize={11} letterSpacing={2} color={PAPER.faint}>{WORDS.page(at + 1, n)}</Text> : null}
        <YStack width={size} height={size} borderRadius={4} overflow="hidden" backgroundColor="#e9dfc8" alignItems="center" justifyContent="center">
          {p?.state === "done" ? <Art path={`/art/stories/${s.id}-${at}.png`} size={size} height={size} smooth />
            : <Small color={PAPER.faint}>{status || (p?.state === "failed" || s.state === "failed" ? "×" : "")}</Small>}
        </YStack>
        {p?.text ? <Text fontSize={17} lineHeight={26} color={PAPER.ink} maxWidth={size}>{p.text}</Text> : null}
        {p?.state === "failed" || s.state === "failed" ? <Small color="#a8432f">{`${WORDS.failed}${(p?.error ?? s.error) ? ` (${p?.error ?? s.error})` : ""}`}</Small> : null}
        {lastTold && last && p?.state === "done" ? <Text fontFamily="$mono" fontSize={13} letterSpacing={3} color={PAPER.ink}>{WORDS.end}</Text> : null}
      </YStack>
      <XStack gap={10} justifyContent="space-between" flexWrap="wrap">
        {at > 0 ? <Action label={WORDS.prev} onPress={() => setAt(at - 1)} ink={ink} /> : <YStack />}
        {!lastTold ? <Action label={WORDS.next} onPress={() => setAt(at + 1)} ink={ink} />
          : p?.state === "failed" ? <Action label={WORDS.again} onPress={onNext} ink={ink} />
          : !last && p?.state === "done" ? <Action label={WORDS.next} onPress={onNext} ink={ink} /> : null}
      </XStack>
      <Action label={WORDS.forget} onPress={onForget} ink={ink} />
    </YStack>
  );
}

export function StorybookScreen({ ink, name: given }: { ink: string; name?: string | null }) {
  const { width } = useWindowDimensions();
  const [kind, setKind] = useState("bedtime");
  const [words, setWords] = useState("");
  const [list, setList] = useState<Story[]>([]);
  const [open, setOpen] = useState<Story | null>(null);
  const [at, setAt] = useState(0);
  const [error, setError] = useState("");
  const [teller, setTeller] = useState<string | null>(null);   // the daemon this device carries, as the hub says (the LIBRARY's way in)
  const load = () => api<{ stories: Story[]; teller?: string | null }>("/api/stories")
    .then((r) => { setList(r.stories ?? []); setTeller(r.teller ?? null); }).catch(() => {});
  const name = given === undefined ? teller : given;
  useEffect(() => { load(); }, []);
  // while a story is being planned or a page told, look again every few seconds; the open one moves to its new page
  const pending = [open, ...list].filter(busy).map((s) => s!.id);
  useEffect(() => {
    if (!pending.length) return;
    const t = setInterval(async () => {
      for (const id of new Set(pending)) {
        try {
          const { story } = await api<{ story: Story }>(`/api/stories/${id}`);
          if (open?.id === id) {
            setOpen(story);
            if (story.pages.length - 1 > at && !busy(open)) setAt(story.pages.length - 1);
          }
          if (!busy(story)) load();
        } catch { /* away: looked at again */ }
      }
    }, 3000);
    return () => clearInterval(t);
  }, [pending.join(","), open?.id, at]);
  const tell = async () => {
    setError("");
    const prompt = words.trim();
    if (kind === OWN && !prompt) { setError(WORDS.aboutOwn); return; }
    const r = await api<{ story?: Story; error?: string }>("/api/story", { kind, prompt });
    if (!r.story) throw new Error(r.error || WORDS.failed);
    setWords(""); setOpen(r.story); setAt(0); load();
  };
  const next = async () => {
    if (!open) return;
    setError("");
    try {
      const r = await api<{ story?: Story; error?: string }>("/api/story/next", { id: open.id });
      if (r.story) { setOpen(r.story); setAt(r.story.pages.length - 1); }
      else if (r.error) setError(r.error);
    } catch (e) { setError((e as Error).message); }
  };
  const who = open?.nickname || name || "Your daemon";
  if (open) return (
    <YStack gap={8}>
      <Reader s={open} at={Math.min(at, Math.max(0, open.pages.length - 1))} setAt={setAt} name={who} ink={ink} width={Math.min(width - 48, 640)}
              onNext={next} onClose={() => { setOpen(null); load(); }}
              onForget={async () => { await api("/api/stories/forget", { id: open.id }).catch(() => {}); setOpen(null); load(); }} />
      {error ? <Small color="$color9">{error}</Small> : null}
    </YStack>
  );
  return (
    <YStack gap={16}>
      <Card gap={10}>
        <Eyebrow>{`${WORDS.eyebrow} · DRAFT`}</Eyebrow>
        <Small>{name ? WORDS.lead(name) : WORDS.noDaemon}</Small>
        {name ? (
          <>
            <XStack gap={8} flexWrap="wrap">
              {KINDS.map((k) => <Chip key={k.id} label={k.label} on={kind === k.id} onPress={() => setKind(k.id)} ink={ink} />)}
              <Chip label={WORDS.own} on={kind === OWN} onPress={() => setKind(OWN)} ink={ink} />
            </XStack>
            <XStack gap={8} flexWrap="wrap" alignItems="center">
              <Entry value={words} onChange={setWords} onSubmit={() => { tell().catch((e) => setError((e as Error).message)); }}
                     placeholder={kind === OWN ? WORDS.aboutOwn : WORDS.about} limit={300} />
              <Action label={WORDS.tell} onPress={() => tell().catch((e) => setError((e as Error).message))} ink={ink} />
            </XStack>
          </>) : null}
        {error ? <Small color="$color9">{error}</Small> : null}
      </Card>
      <YStack gap={10}>
        <Eyebrow>{WORDS.shelf}</Eyebrow>
        {!list.length ? <Small>{WORDS.empty}</Small> : null}
        {list.map((s) => (
          <XStack key={s.id} gap={12} padding={10} borderRadius={8} borderWidth={1} borderColor="$color5" backgroundColor="$color1"
                  alignItems="center" cursor="pointer" role="button" pressStyle={{ backgroundColor: "$color2" }}
                  onPress={() => { setOpen(s); setAt(Math.max(0, s.pages.length - 1)); }}>
            <YStack width={56} height={56} borderRadius={4} overflow="hidden" backgroundColor="#e9dfc8" alignItems="center" justifyContent="center">
              {s.pages[0]?.state === "done" ? <Art path={`/art/stories/${s.id}-0.png`} size={56} height={56} smooth /> : <Small>{busy(s) ? "…" : "×"}</Small>}
            </YStack>
            <YStack flex={1} gap={2}>
              <Text fontFamily="$mono" fontSize={14} fontWeight="700" letterSpacing={1} color="$color12" numberOfLines={1}>{s.title || "…"}</Text>
              <Small>{`${s.nickname} · ${s.pages.filter((p) => p.state === "done").length} of ${s.outline.length || "?"} pages${busy(s) ? " · telling…" : ""}`}</Small>
            </YStack>
          </XStack>))}
      </YStack>
    </YStack>
  );
}
