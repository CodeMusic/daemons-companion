// C-485 (DAEMONS T-610's app half; the user, 2026-11-23: "playing a snippet of a daemon's learned song ... summons it for
// a moment: a window where it plays its full song, and under it the words of its quotation appear as it sings ... where
// its song is only partly learned, only that part of the quote appears clearly; the static of the unlearned notes turns
// the rest into scrambled words. A daemon that knows its whole song shows the whole quote, and the app speaks it in the
// daemon's voice"; 2026-11-24: "the accepted sound and flash, the full song up to that form, the words forming from the
// coloured notes, unknown parts as colour-cycling symbol-words"). PLAY FREELY's summon, as the game sings it
// (src/daemon_song.c DaemonSong_StartSummoned, src/daemon_song_words.c): every verse before its own whole, then its own as
// far as it knows it, its hidden chorus between them once it knows it whole; one the player does not hold sings its own
// verse as something not yet learned. Each word comes in as its first syllable's note is sung, in that note's colour; a
// word sung on a note not yet learned is symbols, redrawn as it sings, their colour moving among the notes it might be.
// Every word DRAFT.
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { createAudioPlayer, setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { CHORUS, noteColours, songOf, withChorus, wordsOf, wordsSung, type SongPart, type SungWord } from "../../../server/src/damagotchi/ownsong";
import { SongStaves, useSinging } from "../../shared/ui/staff";
import { VoiceButton } from "../../shared/ui/voiceButton";
import { makeVoice, voiceState, wholeVoice } from "../../platform/rendering";
import { followVoice } from "../../sound/speaking";
import { soundOf } from "../../sound/tuneSound";
import { ON_PHONE } from "../../platform/net";
import { Action, Art, Card, Eyebrow, Small } from "../../shared/ui/ui";

export const SUMMON_LEAD_MS = 900;                       // the flash and the accepted sound, before it sings
const SCRAMBLE_MS = 110;                                 // a scrambled word redrawn (the game: every 6 frames)
const GLYPHS = "&+=%<>¿¡?!/…ß";                           // the game's own (src/daemon_song_words.c)

export type Coming = { species: number; name: string; share: number; shiny: boolean };

// the whole line's song as it comes: its verses, the earlier ones whole, its own at what it knows; the chorus between
function lineOf(c: Coming): { verses: SongPart[]; shares: number[] } {
  const verses = songOf(c.species, c.shiny);
  return { verses, shares: verses.map((_, i) => (i < verses.length - 1 ? 1 : c.share)) };
}

export function Summoned({ coming, onNote, onGone }: { coming: Coming; onNote: (midi: number) => void; onGone: () => void }) {
  const { verses, shares } = useMemo(() => lineOf(coming), [coming]);
  const line = useMemo(() => withChorus(verses, shares), [verses, shares]);   // as SongStaves and useSinging lay it out
  const words = useMemo(() => line.parts.map((p, i) => wordsSung(p, line.shares[i] ?? 1)), [line]);
  const own = verses[verses.length - 1], whole = coming.share >= 1 && !!own;
  const quote = whole ? wordsOf(own) : "", voice = `daemon:${coming.species}`;
  const singing = useSinging();
  const [stage, setStage] = useState<"coming" | "singing" | "sung">("coming");
  const flash = useRef(new Animated.Value(1)).current;
  const accept = useRef<AudioPlayer | null>(null);

  // it comes: a flash and the accepted sound (its key's chord, rising), then it sings; its voice is asked for at once,
  // so it can say its words as soon as it has sung them
  useEffect(() => {
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: true }).start();
    if (own) {
      const t = 72 + own.tonic - (own.tonic > 6 ? 12 : 0), third = own.minor ? 3 : 4;
      try {
        accept.current = createAudioPlayer({ uri: soundOf(`summon-accept-${t}-${third}`, [[t, 90], [t + third, 90], [t + 7, 90], [t + 12, 380]]) });
        accept.current.play();
      } catch { /* no sound here: the flash says it */ }
    }
    if (whole && ON_PHONE && voiceState(quote, voice) === "none") makeVoice(quote, voice);
    const go = setTimeout(() => { singing.sing(`summon-${coming.species}`, verses, shares); setStage("singing"); }, SUMMON_LEAD_MS);
    return () => { clearTimeout(go); try { accept.current?.remove(); } catch { /* gone */ } };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // each note as it is sung rises from the instrument, as before (C-419 (3))
  const at = singing.at, lastNote = useRef("");
  useEffect(() => {
    if (!at || at.note < 0) return;
    const k = `${at.part}.${at.note}`;
    if (k === lastNote.current) return;
    lastNote.current = k;
    const n = line.parts[at.part]?.notes[at.note];
    if (n) onNote(n[0]);
  }, [at, line, onNote]);
  // sung: it has gone through its song (or the sound could not be made)
  useEffect(() => {
    if (stage === "singing" && (singing.failed || (singing.singing === null && singing.phase === null))) setStage("sung");
  }, [stage, singing.singing, singing.phase, singing.failed]);

  // whole: it says its words in its own voice once it has sung them -- if its voice has come; else the button waits
  const speaker = useAudioPlayer(null);
  useEffect(() => {
    if (stage !== "sung" || !whole || !ON_PHONE) return;
    const f = wholeVoice(quote, voice);
    if (!f) return;
    (async () => { await setAudioModeAsync({ playsInSilentMode: true }); speaker.replace({ uri: f.uri }); speaker.play(); followVoice(speaker); })()
      .catch(() => {});
  }, [stage]);   // eslint-disable-line react-hooks/exhaustive-deps

  // a scrambled word is drawn again while it is in view
  const [tick, setTick] = useState(0);
  const shownWords = words.flatMap((ws, i) => ws.filter((w) => sungYet(at, stage, i, w)));
  const scrambling = shownWords.some((w) => !w.clear);
  useEffect(() => {
    if (!scrambling) return;
    const t = setInterval(() => setTick((n) => n + 1), SCRAMBLE_MS);
    return () => clearInterval(t);
  }, [scrambling]);

  const close = () => { singing.hush(); try { speaker.pause(); } catch { /* gone */ } onGone(); };
  return (
    <Card borderLeftWidth={6} borderLeftColor="$color9" overflow="hidden">
      <XStack gap={12} alignItems="center">
        <Art path={`/art/species/${coming.species}.png`} size={72} />
        <YStack flex={1} gap={2}>
          <Eyebrow>{`${coming.name} CAME TO ITS SONG`}</Eyebrow>
          <Small color="$color10">{stage === "coming" ? "It heard you." : stage === "singing" ? "It sings what it knows."
            : whole ? "It knows its song whole." : coming.share > 0 ? `It knows ${Math.floor(coming.share * 100)}% of its own verse.`
            : "It does not know its own verse yet."}</Small>
        </YStack>
      </XStack>
      <SongStaves parts={verses} shares={shares} at={stage === "singing" ? at : null} g={6} />
      {/* its words, a verse a line, the chorus in italics between, as far as they have been sung */}
      <YStack gap={6} paddingTop={4}>
        {line.parts.map((p, i) => {
          const ws = words[i].filter((w) => sungYet(at, stage, i, w));
          if (!ws.length) return null;
          const chorus = p.name === CHORUS;
          return (
            <Text key={i} fontSize={chorus ? 16 : 18} lineHeight={chorus ? 24 : 27} fontStyle={chorus ? "italic" : "normal"} color="$color12">
              {ws.map((w, j) => (
                <Text key={j} fontWeight={w.clear ? "600" : "400"} color={w.clear ? noteColours(p.notes[w.note]?.[0] ?? 60)[0] : scrambledInk(w, tick, j)}>
                  {(j ? " " : "") + (w.clear ? w.word : scrambled(w.word, tick, i * 64 + j))}
                </Text>
              ))}
            </Text>
          );
        })}
      </YStack>
      {stage === "sung" ? (
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          {whole ? <VoiceButton text={quote} voice={voice} /> : null}
          <Action label="LET IT GO ON ITS WAY" onPress={close} />
        </XStack>
      ) : null}
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#fff6d8", opacity: flash }} />
    </Card>
  );
}

// a word is in view once its first syllable's note has begun (every word, once it has sung)
function sungYet(at: { part: number; note: number } | null, stage: string, part: number, w: SungWord) {
  if (stage === "sung") return true;
  if (!at || stage !== "singing") return false;
  return part < at.part || (part === at.part && w.note <= at.note);
}
// symbols where the word stands, as many as it has letters, drawn again each tick
function scrambled(word: string, tick: number, seed: number) {
  let out = "";
  for (let k = 0; k < word.length; k++) {   // a small hash of where it stands and when, so no two ticks or letters agree for long
    let h = (Math.imul(seed + 1, 374761393) + Math.imul(k + 1, 668265263) + Math.imul(tick + 1, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519 | 0);
    out += GLYPHS[((h ^ (h >>> 13)) >>> 0) % GLYPHS.length];
  }
  return out;
}
// its colour never fixed: the colour of one of the notes it might be, moving on each tick
function scrambledInk(w: SungWord, tick: number, j: number) {
  const c = w.candidates.length ? w.candidates[(tick + j) % w.candidates.length] : 60;
  return noteColours(c)[0];
}
