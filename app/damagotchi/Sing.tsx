// C-362 (the user, 2026-11-14: "a new daemon routine where your daemon sings a song either from a prompt, your own lyrics
// with style guide, or simply from the daemons own creations ... using that same persona methods we created"; by
// multiple choice: ACE-Step's own singing): THE DAEMON SINGS -- three ways in: A PROMPT (it writes the words), YOUR
// LYRICS with a style, or ITS OWN (its persona of the day writes and styles it). The hub writes it on the house's mind and
// sings it on the music maker (about two or three minutes), painting its cover meanwhile; the song is a creation, kept
// on this phone once it is ready and played here. Every word DRAFT.
import { useEffect, useState } from "react";
import { Text, TextArea, XStack, YStack } from "../shared/pad/controls";
import { api } from "../platform/net";
import { keep, mine, type Creation } from "../platform/creations";
import { Action, Card, CareKey, Entry, Eyebrow, Small } from "../shared/ui/ui";
import { CreationsScreen, RecordCover, SongPlayer } from "./Creations";
import { singAbout } from "../platform/commandsRun";

type Mode = "prompt" | "lyrics" | "own";
const SAID: Record<Mode, string> = {
  prompt: "Say what the song is about, and it writes the words and sings them.",
  lyrics: "Give it your words, and how to sing them; it sings them as they are.",
  own: "It writes a song of its own, from its day -- what it is, how it is cared for, what it hopes for -- and sings it.",
};

// C-843 (the user, 2026-12-26): THE THREE SONG METHODS -- none chosen, the hour's own models make it
type Method = "sunlight" | "twilight" | "sung";
const METHOD: Record<Method, { key: string; said: string }> = {
  sunlight: { key: "SUNLIGHT", said: "Sprouted by sunlight: made by the day's models, in a few minutes." },
  twilight: { key: "TWILIGHT", said: "Grown through twilight: made overnight by the night's models, and ready by morning." },
  sung: { key: "INTO BEING", said: "Sung into being: its own tune, in its own voice, with words about what you ask." },
};

export function SingScreen({ ink, name, onClose }: { ink: string; name: string; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("prompt");
  const [method, setMethod] = useState<Method | null>(null);
  const [sungLine, setSungLine] = useState("");
  const [request, setRequest] = useState(""), [style, setStyle] = useState("");
  const [asked, setAsked] = useState<string | null>(null);              // the song being made, by id
  const [row, setRow] = useState<Creation | null>(null);
  const [kept, setKept] = useState<ReturnType<typeof mine>[number] | null>(null);
  const [gallery, setGallery] = useState(false);
  const [error, setError] = useState("");
  // while the song is written and sung, look again every few seconds; once ready, keep it on this phone
  useEffect(() => {
    if (!asked) return;
    let stop = false;
    const look = async () => {
      const c = (await api<{ creations: Creation[] }>("/api/creations?kind=song")).creations.find((x) => x.id === asked) ?? null;
      if (stop) return;
      setRow(c);
      if (c?.state === "ready") { setKept(mine("song").find((x) => x.id === c.id) ?? await keep(c, "household")); return; }
      if (c?.state === "failed") return;
      setTimeout(() => { look().catch(() => {}); }, 6000);
    };
    look().catch((e) => setError((e as Error).message));
    return () => { stop = true; };
  }, [asked]);

  const singNow = async () => {
    setError(""); setRow(null); setKept(null); setSungLine("");
    if (method === "sung") {   // its own song with new words, played here as the chat plays it
      if (!request.trim()) { setError("What to sing about."); return; }   // DRAFT
      try { setSungLine((await singAbout(request)).line || "…"); } catch (e) { setError((e as Error).message); }
      return;
    }
    const r = await api<{ song: { id: string } }>("/api/sing", { mode, request, style, ...(method ? { method } : {}) });
    setAsked(r.song.id);
  };
  const pickMethod = (m: Method) => { setMethod(method === m ? null : m); if (m === "sung") setMode("prompt"); };

  if (gallery) return <CreationsScreen ink={ink} start="song" onClose={() => setGallery(false)} />;
  if (kept) return <SongPlayer k={kept} ink={ink} onBack={() => { setKept(null); setAsked(null); setRow(null); }} />;
  return (
    <YStack gap={12}>
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color="$color12" cursor="pointer" role="link" onPress={onClose}>{"‹ THE STUDIO"}</Text>
      <Card>
        <Eyebrow>{"THE DAEMON SINGS · DRAFT"}</Eyebrow>
        <Small>{`${name} sings you a song. ${SAID[mode]}`}</Small>
        <XStack gap={8} marginTop={6}>
          <CareKey label="PROMPT" ink={ink} lit={mode === "prompt"} onPress={() => setMode("prompt")} />
          {method !== "sung" ? <CareKey label="MY WORDS" ink={ink} lit={mode === "lyrics"} onPress={() => setMode("lyrics")} /> : null}
          {method !== "sung" ? <CareKey label="ITS OWN" ink={ink} lit={mode === "own"} onPress={() => setMode("own")} /> : null}
        </XStack>
        <XStack gap={8} marginTop={6}>
          {(Object.keys(METHOD) as Method[]).map((m) => <CareKey key={m} label={METHOD[m].key} ink={ink} lit={method === m} onPress={() => pickMethod(m)} />)}
        </XStack>
        <Small>{method ? METHOD[method].said : "Choose how it is made, or leave it to the hour: by day the day's models, at night the night's."}</Small>
        {mode === "prompt" ? <Entry value={request} onChange={setRequest} onSubmit={() => {}} placeholder="a song about…" limit={300} /> : null}
        {mode === "lyrics" ? (
          <TextArea value={request} onChangeText={setRequest} placeholder={"[verse]\nYour words, a line at a time…\n\n[chorus]\n…"} maxLength={3000}
                    minHeight={180} backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={14} />
        ) : null}
        {method === "sung" ? null : <Entry value={style} onChange={setStyle} onSubmit={() => {}} limit={200}
               placeholder={mode === "lyrics" ? "how to sing it: slow folk, piano, hopeful…" : "a style, if you like (or leave it to it)"} />}
        <Action label={`SING, ${name}`} ink={ink} onPress={singNow} />
        {error ? <Small color="$color8">{error}</Small> : null}
        {sungLine ? <Small color="$color12">{sungLine}</Small> : null}
      </Card>
      {asked ? (
        <Card alignItems="center">
          {row ? <RecordCover c={row} size={200} /> : null}
          <Small color="$color12">{!row ? "Asking the hub…" : row.state === "failed" ? `It could not sing it: ${row.meta.error ?? "?"}`
            : row.meta.stage === "writing" ? `${name} is writing the words…`
            : row.meta.stage === "waiting" ? (row.meta.method === "twilight" ? `"${row.title}" will grow through twilight: it is made overnight, and ready by morning.` : `"${row.title}" waits its turn to be sung.`)
            : `${name} is singing "${row.title}"… ${row.meta.method === "twilight" ? "SongGeneration takes several minutes." : "about two or three minutes."}`}</Small>
        </Card>
      ) : null}
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color="$color12" cursor="pointer" role="link"
            onPress={() => setGallery(true)}>{"EVERY SONG ›"}</Text>
    </YStack>
  );
}
