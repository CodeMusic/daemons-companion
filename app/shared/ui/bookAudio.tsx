// C-277 (the user, 2026-11-03: "for any book we have recorings we should link to the (git audio ideally for storage
// reasons) and be able to listen to the book. inside would be an option to play it, along with a similar share button so
// u could sent it or save it to files"): LISTEN inside each book that has a recording -- DAEMONS' MP3s (docs/books/audio,
// made by tools/bookaudio.py, T-518, each book in its own voice), from DAEMONS on GitHub as published; nothing of them
// is in this repository. The phone fetches a book once and keeps it in the app's documents (audio/), so it plays with no
// signal; the site streams it. The chapters beside each MP3 step it back and on, and where it was left is kept. SHARE
// hands the kept book on, to Files or anyone, as the manuals' PDFs are (manual.ts); on the site, a tab. THE HERMETIC
// LAYER's recording is sealed in DAEMONS: once the book is held, the device opens it with the key the book's own warning
// gives (sealed.ts) and keeps it (the user, by multiple choice: "Unseal it on the device"); so are the dawn half's and THE
// UNITY BOOK's, each with its own book's key (C-299, the user 2026-11-05; the mended book in "one voice"). A book plays on with its page
// left or the screen locked, and shows on the lock screen. A kept book knows which reading it is (bookaudio.py's sources
// hash); when DAEMONS has published a newer one, the next LISTEN fetches it (the user, 2026-11-07: "have build all audio?"
// -- THE SUBTLE LAYER was read again, and a phone that kept it would never have heard). The shelf's other books have
// their voices too (DAEMONS T-543, the user 2026-11-10: "if we have new books we should follow suit so they also have a
// voice"): the five MANUALS and THE OLD WORD, LISTEN in each (Manual.tsx). THE ORIGIN OF A DAEMON's whole-book recording
// is sealed too (DAEMONS T-533), and LISTEN is there only once every section of the book is back: the device opens it with
// the last word of the book's own last page (keyOfBook("origin", ...)), which it holds only then (Origin.tsx). Every word DRAFT.
import { createAudioPlayer, setAudioModeAsync, useAudioPlayerStatus, type AudioPlayer } from "expo-audio";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { Text, XStack, YStack } from "../pad/controls";
import { AUDIO, BOOKS, fetched, heard, kept, leave, leftAt, published, type Heard, type Marks, type Recorded } from "../../platform/bookFile";
import { shareMp3 } from "../../platform/files";
import { ON_PHONE } from "../../platform/net";
import { keyOfBook } from "../../state/sealed";
import { ListenControl } from "./listenControl";
import { Action, Small, useInk } from "./ui";
import { barHeight, darkPaper, PLAIN, useBookLook, wash } from "./bookLook";   // C-309

export type { Recorded };

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`;
};

// The one book player, kept as long as the app runs (the user, 2026-11-03: "Yes, add it" -- a book plays on with the
// screen locked): leaving a book's page does not stop it, and the lock screen shows the book and its controls. One book
// plays at a time; LISTEN in another moves it there, keeping where the first was left. expo-audio sets the whole audio
// mode on every call, so a care sound elsewhere can take the background away -- the book asks for it again on every
// LISTEN and as the app leaves the screen. doNotMix, since only a book that does not mix is shown on the lock screen.
const BOOK_MODE = { playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" } as const;
let player: AudioPlayer | null = null;
let current: { which: Recorded; uri: string } | null = null;
let pending: number | null = null;   // where to start, once the book has loaded
let marked = 0;                      // when the bookmark was last written, as it plays
function bookPlayer(): AudioPlayer {
  if (player) return player;
  const p = (player = createAudioPlayer(null));
  p.addListener("playbackStatusUpdate", (s) => {
    if (!current) return;
    if (s.isLoaded && pending != null) { const at = pending; pending = null; p.seekTo(at).catch(() => {}); return; }
    if (s.didJustFinish) { leave(current.which, 0); p.clearLockScreenControls(); return; }   // the end: next time, the start
    if (s.playing && Date.now() - marked > 15000) { marked = Date.now(); leave(current.which, s.currentTime); }
  });
  AppState.addEventListener("change", (state) => {
    if (state !== "active" && current && p.playing) setAudioModeAsync(BOOK_MODE).catch(() => {});
  });
  return p;
}

// LISTEN, its chapters and SHARE, for one book; `warning` is a sealed book's own first entry (its WARNING, BLESSING or
// ATTESTATION) -- or, for THE ORIGIN OF A DAEMON, its last page (T-533) -- which holds its key
export function Listen({ which, warning }: { which: Recorded; warning?: string }) {
  const B = BOOKS[which];
  const ink = useInk();
  const p = bookPlayer();
  const status = useAudioPlayerStatus(p);
  const [h, setH] = useState<Heard | null>(() => kept(which));
  const [marks, setMarks] = useState<Marks | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);   // a newer reading is out than the one kept here
  const key = warning ? keyOfBook(which === "eudaimon" || which === "unity" || which === "origin" ? which : "hermetic", warning) : null;

  useEffect(() => {   // how long it is, before anything is fetched (an open book's chapters are small)
    if (!kept(which) && !B.sealed) fetched(`${AUDIO}${B.file}.chapters.json`)
      .then((b) => setMarks(JSON.parse(new TextDecoder().decode(b)))).catch(() => {});
    if (ON_PHONE && kept(which)) published(which).then((s) => { if (s && s !== kept(which)?.sources) setStale(true); });
  }, [which]);

  const mine = current?.which === which;   // this book is the one in the player
  const info = h ?? marks;
  const entries = (info?.chapters ?? []).filter((c) => c.kind === "entry");
  const now = mine ? status.currentTime ?? 0 : 0;
  const here = (info?.chapters ?? []).filter((c) => c.start <= now + 0.5).pop();

  // the book to play or hand on: the one kept, or fetched -- again, when a newer reading is out; with no signal, the kept one
  const ready = async (): Promise<Heard> => {
    let got = h;
    if (got && !stale) return got;
    setBusy(B.sealed ? "Opening it…" : !ON_PHONE ? "Finding it…" : got ? "Fetching the newer reading…" : "Fetching it from DAEMONS, once…");   // DRAFT
    if (got && current?.which === which) { leave(which, p.currentTime); p.pause(); current = null; }   // never write under the player
    try { got = await heard(which, key, setBusy, !!got); setStale(false); }
    catch (e) { if (!got) throw e; }
    setH(got);
    return got;
  };
  const play = async () => {
    setError("");
    try {
      const got = await ready();
      await setAudioModeAsync(BOOK_MODE);
      if (current?.uri !== got.uri) {
        if (current) leave(current.which, p.currentTime);
        p.replace({ uri: got.uri });
        current = { which, uri: got.uri };
        pending = leftAt()[which] ?? null;
        p.setActiveForLockScreen(true, { title: B.title, artist: "DAEMONS", albumTitle: "Read aloud, DRAFT" },   // DRAFT
                                 { showSeekForward: true, showSeekBackward: true });
      }
      p.play();
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const pause = () => { p.pause(); if (mine) leave(which, p.currentTime); };
  const to = (s: number) => { p.seekTo(Math.max(0, s)).catch(() => {}); leave(which, s); };
  const back = () => { const prev = [...entries].reverse().find((c) => c.start < now - 3); to(prev ? prev.start : 0); };
  const on = () => { const next = entries.find((c) => c.start > now + 0.5); if (next) to(next.start); };
  const share = async () => {
    setError("");
    try {
      const got = await ready();
      await shareMp3(got.uri, B.title);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const tab = async () => {
    if (!B.sealed) { window.open(`${AUDIO}${B.file}.mp3`, "_blank"); return; }
    try { window.open((await ready()).uri, "_blank"); } finally { setBusy(null); }
  };

  // C-309: the voice module -- the open book's look (bookLook.tsx) on the player: its paper and ink, its glyph, its voice
  // drawn in its own wave and grain and breathing on its tempo while it plays; the book as a ribbon of its chapters, the
  // one being heard lit and named large, so the listener sees where in the book they are
  const l = useBookLook(which);
  const plain = l === PLAIN;
  const dark = darkPaper(l);
  const words = dark ? "#f1eef4" : plain ? "$color12" : "#24212a";
  const playing = mine && status.playing;
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT(Date.now() / 1000), 110);
    return () => clearInterval(id);
  }, [playing]);
  const breath = playing ? (1 - Math.cos((2 * Math.PI * t) / l.tempo)) / 2 : 0;
  const name = (x: string) => (l.type.caps ? x.toUpperCase() : x);
  const total = info?.duration ?? status.duration ?? 0;
  const k = here && here.kind === "entry" ? entries.indexOf(here) : entries.filter((c) => c.start <= now + 0.5).length - 1;
  const r = Math.min(l.edge, 3);
  // a book of hundreds of entries (SUNG INTO BEING: a daemon each) draws its ribbon by section; the keys still step by entry
  const many = entries.length > 120;
  const ribbon = many ? (info?.chapters ?? []).filter((c) => c.kind === "section") : entries;
  const span = (i: number) => many ? (ribbon[i + 1]?.start ?? total) - ribbon[i].start : ribbon[i].end - ribbon[i].start;
  const kr = many ? ribbon.filter((c) => c.start <= now + 0.5).length - 1 : k;
  // the module's keys: the day's (Action) with no book open; in a book, outlined in its ink, cornered as it is
  const Key = ({ label, onPress }: { label: string; onPress: () => unknown }) => plain ? <Action label={label} onPress={onPress} /> : (
    <XStack role="button" cursor="pointer" onPress={() => { onPress(); }} paddingHorizontal={14} paddingVertical={8}
            borderWidth={1.5} borderColor={l.ink} borderRadius={Math.min(l.edge, 14)} hoverStyle={{ backgroundColor: wash(l.ink, 0.12) }}
            pressStyle={{ backgroundColor: wash(l.ink, 0.22) }}>
      <Text fontFamily="$mono" fontSize={12} letterSpacing={1} fontWeight="700" color={l.ink}>{label}</Text>
    </XStack>
  );
  return (
    <YStack backgroundColor={plain ? "$color1" : l.paper} borderWidth={1} borderColor={plain ? "$color5" : wash(l.ink, 0.45)}
            borderRadius={Math.max(4, l.edge)} padding={16} gap={10} aria-label={`${B.title}, the voice`}>
      <XStack alignItems="center" gap={8}>
        <Text fontSize={16} color={l.ink}>{l.glyph}</Text>
        <Text fontFamily="$mono" fontSize={12} letterSpacing={2} fontWeight="700" color={l.ink}>
          {`LISTEN${info ? ` · ${Math.round(info.duration / 60)} MIN` : ""}`}</Text>
      </XStack>
      {/* the voice, in the book's own wave */}
      <XStack height={34} alignItems="center" gap={l.grain > 22 ? 2 : 3}>
        {Array.from({ length: l.grain }, (_, i) => (
          <YStack key={i} flex={1} borderRadius={r} backgroundColor={l.ink} opacity={playing ? 0.55 + 0.45 * breath : 0.35}
                  height={Math.max(2, Math.round(34 * barHeight(l, i, l.grain, t, playing)))} />
        ))}
      </XStack>
      {/* the book as its chapters, the one heard lit */}
      {ribbon.length && total ? (
        <XStack height={8} gap={2}>
          {ribbon.map((c, i) => (
            <YStack key={i} flex={Math.max(1, span(i))} borderRadius={r} cursor={mine ? "pointer" : "default"}
                    onPress={() => mine && to(c.start)} aria-label={c.title}
                    backgroundColor={i === kr && mine ? l.ink : wash(l.ink, i < kr && mine ? 0.45 : 0.16)}
                    opacity={i === kr && playing ? 0.6 + 0.4 * breath : 1} />
          ))}
        </XStack>
      ) : null}
      {mine && here ? (
        <YStack gap={2} borderLeftWidth={3} borderLeftColor={l.ink} paddingLeft={10} paddingVertical={4}
                backgroundColor={wash(l.ink, 0.08 + 0.06 * breath)} borderRadius={r}>
          <Text fontFamily="$mono" fontSize={10} letterSpacing={2} color={l.faint}>
            {`NOW READING${k >= 0 ? ` · ${k + 1} OF ${entries.length}` : ""}`}</Text>
          <Text fontSize={19} lineHeight={25} fontWeight="700" fontStyle={l.type.italic ? "italic" : "normal"} color={words}>
            {`${name(here.title)}  `}<Text color={l.ink}>{l.glyph}</Text></Text>
          <Text fontFamily="$mono" fontSize={11} color={l.faint}>{`${clock(now)} of ${clock(total)}`}</Text>
        </YStack>
      ) : null}
      <Text fontSize={13} lineHeight={19} color={l.faint} fontStyle={l.type.italic ? "italic" : "normal"}>
        {busy ?? `${B.reads}${!mine && leftAt()[which] ? ` It goes on from ${clock(leftAt()[which]!)}.` : ""}${stale ? " A newer reading is out; LISTEN fetches it." : ""}${B.draft === false ? "" : " DRAFT"}`}</Text>
      <XStack gap={10} flexWrap="wrap" alignItems="center">
        <ListenControl phase={busy ? "making" : playing ? "speaking" : null} onListen={play} onStop={pause}
                       ink={plain ? ink : l.paper} ring={plain ? undefined : l.ink} word={plain ? undefined : words} />
        {mine && entries.length ? <Key label="‹ Chapter" onPress={back} /> : null}
        {mine && entries.length ? <Key label="Chapter ›" onPress={on} /> : null}
        {ON_PHONE ? <Key label="Share" onPress={share} /> : <Key label="Open in a tab" onPress={tab} />}
      </XStack>
      {error ? <Small color="$color9">{error}</Small> : null}
    </YStack>
  );
}
