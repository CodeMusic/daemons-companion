// C-489 (the user, 2026-11-24): THE BOOK OF QUOTATIONS in the LIBRARY, "as far as summoning has filled it, made by the
// app in the final book's layout by category, as CALLOW SCHOOL is" -- with C-491's line (the user, 2026-11-23: "in each
// type section ... show the evolved forms beside each other ... the first sprite with an arrow to the next evolution
// sprite ... under each daemon in the book we see the music for its verse, and under the music the quote that belongs to
// that part ... under that is the full complete song ... as the song plays ... the sprite above of that daemon is
// illuminated as it sings, during the chorus the arrow itself will illuminate and the first daemon's illumination will
// fade (but will always still have a glow even after its part is sung) ... its sprite will animate a bit, kinda like it
// is dancing ... click to just hear the music, or click to just hear the quote ... the full complete presentation").
//
// T-600's layout: a section a type, opening on its key -- the scale on its staff, the sharps and flats in their colours,
// the key's colours named -- and its style of quotation; then each line heard, by INDEX number. A form's quote shows as
// far as a summon has sung it, or as a daemon held knows it (the user, 2026-12-31; server/src/library/quotations.ts),
// scrambled beyond, as the summon draws it (Summoned.tsx).
// THE WHOLE SONG sings with its quotes as lyrics (T-614; the user, 2026-12-01 and 12-05: each daemon's own voice, singing):
// every verse the player has heard whole is SUNG by its own daemon, the chorus by the line's last, as the hub's singing
// door makes them (C-710, GET /api/sung?line=1). Where no singer can be reached -- a phone hosting alone, away from home,
// a hub with no singing door -- a quote with no sung voice kept is said in its daemon's voice as its verse begins, on a
// phone: never both at once. The title is the user's (T-600); THE FULL BOOK, its code and its riddle, are theirs and are
// not here. Every word DRAFT.
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, View } from "react-native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { CHORUS, keySignature, noteColours, SONGS, spell, withChorus, wordsOf, wordsSung, type SongPart, type SungWord } from "../../../server/src/damagotchi/ownsong";
import type { BookForm, BookLine, BookSection, QuotationsBook as BookT } from "../../../server/src/library/quotations";
import { SongStaff, SongStaves, useSinging, type SongAt } from "../../shared/ui/staff";
import { VoiceButton } from "../../shared/ui/voiceButton";
import { makeVoice, voiceState, wholeVoice } from "../../platform/rendering";
import { followVoice } from "../../sound/speaking";
import { ON_PHONE } from "../../platform/net";
import { useApi } from "../../platform/useApi";
import { usePlace } from "../../state/place";
import { previewQuery } from "../../state/preview";
import { Action, Art, Card, Eyebrow, Small } from "../../shared/ui/ui";

const WORDS = {   // DRAFT, every one
  title: "THE BOOK OF QUOTATIONS",
  about: "Every daemon you hold writes its quotation here, as far as it knows its verse, and so does any that comes to its song in PLAY FREELY. Where a verse is not known yet, the words are still static.",
  none: "You hold no daemon of this type yet, and none has come to its song. Play one's hook in PLAY FREELY, in its key.",
  notYet: "NOT YET SUMMONED",
  entry: "its INDEX entry stands in until its quotation is set to its verse",
  placeholder: "placeholder words until its quotation is set to its verse",
  music: "♪  THE MUSIC", whole: "▶  THE WHOLE SONG", stop: "■  STOP",
  wholeSong: "THE WHOLE SONG", chorus: "CHORUS",
  voiceOnPhone: "No singer can be reached. On a phone, the quotes not sung yet are said in their daemons' voices.",
  voiceComing: "Its voices are being made; play it again once they have come and it says its words.",
  sungComing: "Some of its verses are still being sung for the first time. Play it again in a minute to hear them.",
};
const GLYPHS = "&+=%<>¿¡?!/…ß";                           // the game's own scrambled letters (src/daemon_song_words.c)
const SCRAMBLE_MS = 110;
const WIDE_AT = 600;                                     // a page this wide sets its verses side by side under their forms

// ------------------------------------------------------------------------------------------------- a line as a song
type Slot = { kind: "verse"; form: number } | { kind: "chorus"; after: number };
interface LineSong { key: string; verses: SongPart[]; shares: number[]; parts: SongPart[]; partShares: number[]; slots: Slot[] }
function songOfLine(line: BookLine): LineSong {
  const verses = line.forms.map((f) => SONGS.parts[String(f.species)]).filter(Boolean);
  const shares = line.forms.map((f) => f.share);
  const { parts, shares: partShares } = withChorus(verses, shares);   // as useSinging and SongStaves lay it out
  const slots: Slot[] = [];
  let v = 0;
  for (const p of parts) slots.push(p.name === CHORUS ? { kind: "chorus", after: v - 1 } : { kind: "verse", form: v++ });
  return { key: line.forms.map((f) => f.species).join("-"), verses, shares, parts, partShares, slots };
}
// what the voice says over a part, and whose voice: a verse's quote once it is whole, the chorus's words in its last form's
function lyricOf(line: BookLine, song: LineSong, slot: number): { text: string; voice: string } | null {
  const s = song.slots[slot], p = song.parts[slot];
  if (!s || !p) return null;
  if (s.kind === "chorus") {
    const last = line.forms[line.forms.length - 1];
    const text = wordsOf(p);
    return text ? { text, voice: `daemon:${last.species}` } : null;
  }
  const f = line.forms[s.form];
  return f && f.share >= 1 && wordsOf(p) ? { text: wordsOf(p), voice: `daemon:${f.species}` } : null;
}

// where a line stands as it is sung: each form resting, singing (lit, dancing) or sung (the glow it keeps); each arrow lit
// in its chorus, and passed after it
type Lit = "rest" | "singing" | "glow";
interface Standing { at: SongAt | null; reached: number; kept: boolean }
const slotOfForm = (song: LineSong, i: number) => song.slots.findIndex((s) => s.kind === "verse" && s.form === i);
const slotOfArrow = (song: LineSong, i: number) => song.slots.findIndex((s) => s.kind === "chorus" && s.after === i);
function formLit(song: LineSong, st: Standing, i: number): Lit {
  const k = slotOfForm(song, i);
  if (st.at && st.at.part === k) return "singing";
  return st.kept || st.reached > k ? "glow" : "rest";
}
function arrowLit(song: LineSong, st: Standing, i: number): Lit {
  const k = slotOfArrow(song, i);
  if (k < 0) return st.kept || st.reached > slotOfForm(song, i + 1) - 1 && st.reached >= slotOfForm(song, i + 1) ? "glow" : "rest";
  if (st.at && st.at.part === k) return "singing";
  return st.kept || st.reached > k ? "glow" : "rest";
}
// a part's notes as the staff dims them while it is sung: null not singing, -1 not reached, Infinity passed
function sungOf(st: Standing, slot: number): number | null {
  if (!st.at) return null;
  return slot < st.at.part ? Infinity : slot > st.at.part ? -1 : st.at.note;
}

// ------------------------------------------------------------------------------------------------- the book
export function QuotationsBook() {
  const [b] = useApi<BookT>(`/api/quotations${previewQuery() ? "?preview=1" : ""}`);
  const singing = useSinging();                          // one song at a time in the whole book
  const lyric = useAudioPlayer(null);
  const [playing, setPlaying] = useState<{ line: BookLine; song: LineSong; mode: "music" | "whole" } | null>(null);
  const [reached, setReached] = useState(-1);
  const [kept, setKept] = useState<Record<string, true>>({});
  const [tick, setTick] = useState(0);

  const on = playing && singing.singing === playing.song.key ? playing : null;
  const at = on ? singing.at : null;
  // how far it has gone, and once it has sung through, every form of its line keeps its glow
  useEffect(() => { if (at && at.part > reached) setReached(at.part); }, [at, reached]);
  const wasOn = useRef<string | null>(null);
  useEffect(() => {
    if (singing.singing) { wasOn.current = singing.singing; return; }
    if (wasOn.current && playing?.song.key === wasOn.current && !singing.failed) setKept((k) => ({ ...k, [wasOn.current!]: true }));
    wasOn.current = null;
  }, [singing.singing, singing.failed, playing]);
  // THE WHOLE SONG with no singer to reach: the words of a part with no sung voice, said in their daemon's voice as the
  // part begins, those not made yet asked for now
  const said = on?.mode === "whole" && singing.voiced && !singing.voiced.singer ? singing.voiced : null;
  const unsaid = useMemo(() => !said || !on || !ON_PHONE ? [] : on.song.slots.flatMap((_, i) => {
    const l = said.sung[i] ? null : lyricOf(on.line, on.song, i);
    return l && voiceState(l.text, l.voice) !== "ready" ? [l] : [];
  }), [said, on]);
  useEffect(() => { for (const l of unsaid) if (voiceState(l.text, l.voice) === "none") makeVoice(l.text, l.voice); }, [unsaid]);
  const saidAt = useRef(-1);
  useEffect(() => {
    if (!said || !on || !at || at.part === saidAt.current || said.sung[at.part]) return;
    saidAt.current = at.part;
    const l = lyricOf(on.line, on.song, at.part), f = l && ON_PHONE ? wholeVoice(l.text, l.voice) : null;
    if (!f) return;
    (async () => { await setAudioModeAsync({ playsInSilentMode: true }); lyric.replace({ uri: f.uri }); lyric.play(); followVoice(lyric); })().catch(() => {});
  }, [said, on, at, lyric]);
  const note = on?.mode !== "whole" || !singing.voiced?.missing ? null
    : singing.voiced.singer ? WORDS.sungComing
    : !ON_PHONE ? WORDS.voiceOnPhone : unsaid.length ? WORDS.voiceComing : null;
  // a scrambled word is drawn again while its line is sung
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setTick((n) => n + 1), SCRAMBLE_MS);
    return () => clearInterval(t);
  }, [on]);

  const hushAll = () => { singing.hush(); try { lyric.pause(); } catch { /* gone */ } };
  const play = (line: BookLine, song: LineSong, mode: "music" | "whole") => {
    hushAll();
    if (on?.song.key === song.key && on.mode === mode) { setPlaying(null); return; }   // the same key again: stop
    setPlaying({ line, song, mode }); setReached(-1); saidAt.current = -1;
    setKept((k) => { const n = { ...k }; delete n[song.key]; return n; });
    singing.sing(song.key, song.verses, song.shares, 0,
                 mode === "whole" ? { species: line.forms[line.forms.length - 1].species, line: true } : undefined);
  };
  const stop = () => { hushAll(); setPlaying(null); };

  if (!b) return <Small>Opening the book…</Small>;
  return (
    <YStack gap={14}>
      <Card gap={8}>
        <XStack alignItems="center" gap={10}>
          <Quotes size={44} />
          <YStack flex={1} gap={2}>
            <Eyebrow>{b.title || WORDS.title}</Eyebrow>
            <Small>{`${b.heard} of ${b.forms} daemons heard · ${b.whole} quotations whole`}</Small>
          </YStack>
        </XStack>
        <Small>{WORDS.about}</Small>
      </Card>
      {b.sections.map((s) => (
        <Section key={s.type} s={s} render={(line) => {
          const key = line.forms.map((f) => f.species).join("-");
          const mine = on?.song.key === key;
          return <LinePage key={key} line={line} tick={mine ? tick : 0} note={mine ? note : null}
                           st={{ at: mine ? at : null, reached: mine ? reached : playing?.song.key === key ? reached : -1, kept: !!kept[key] }}
                           making={mine && singing.phase === "making"} onPlay={play} onStop={stop} />;
        }} />
      ))}
      {singing.failed ? <Small>{singing.failed}</Small> : null}
    </YStack>
  );
}

// a section a type, folded as CALLOW SCHOOL's floors are: its key, its style, its lines heard
function Section({ s, render }: { s: BookSection; render: (line: BookLine) => React.ReactNode }) {
  const [open, setOpen] = usePlace(`library.quotations.${s.type}`, false);
  const ink = noteColours(s.tonic)[0], heard = s.lines.filter((l) => l.heard);
  return (
    <Card borderLeftWidth={6} borderLeftColor={ink} gap={10}>
      <XStack onPress={() => setOpen((o) => !o)} alignItems="center" gap={10} cursor="pointer" role="button" aria-expanded={open}>
        <YStack flex={1} gap={2}>
          <Text fontFamily="$mono" fontSize={15} fontWeight="800" letterSpacing={1.5} color={ink}>{s.type}</Text>
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10">{`${s.key.toUpperCase()} · ${s.style}`}</Text>
        </YStack>
        <Text fontFamily="$mono" fontSize={12} color={s.heard ? "$color11" : "$color8"}>{`${s.heard} / ${s.forms}`}</Text>
        <Text fontSize={18} color="$color10">{open ? "−" : "+"}</Text>
      </XStack>
      {open ? (
        <YStack gap={14}>
          <KeyPage s={s} />
          {heard.length ? heard.map(render) : <Small color="$color8">{WORDS.none}</Small>}
        </YStack>
      ) : null}
    </Card>
  );
}

// T-600 (the user, 2026-11-18: "so the visual pattern can also teach you the key"): the section's key -- its scale on the
// staff, the key signature's sharps and flats in their colours, each note of the key named in its colour
function KeyPage({ s }: { s: BookSection }) {
  const scale = useMemo((): SongPart => {
    const steps = s.minor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12], base = 60 + s.tonic - (s.tonic > 7 ? 12 : 0);
    return { name: s.type, stage: 0, type: s.type, key: s.key, tonic: s.tonic, minor: s.minor, bpm: 96, from: 0, to: 0,
             notes: steps.map((k) => [base + k, 1, 0]), bass: [] };
  }, [s]);
  const sig = keySignature(s.key);
  return (
    <YStack gap={8} paddingBottom={4} borderBottomWidth={1} borderBottomColor="$color5">
      <SongStaff part={scale} share={1} g={7} />
      <XStack gap={10} flexWrap="wrap">
        {scale.notes.slice(0, 7).map(([m]) => {
          const sp = spell(m, sig), c = noteColours(m);
          return (
            <XStack key={m} alignItems="center" gap={4}>
              <XStack width={14} height={14} borderRadius={7} overflow="hidden">
                <YStack flex={1} backgroundColor={c[0]} />{c[1] ? <YStack flex={1} backgroundColor={c[1]} /> : null}
              </XStack>
              <Text fontFamily="$mono" fontSize={12} color="$color11">{sp.letter + (sp.accidental > 0 ? "♯" : sp.accidental < 0 ? "♭" : "")}</Text>
            </XStack>
          );
        })}
      </XStack>
      {s.why ? <Text fontSize={14} lineHeight={20} fontStyle="italic" color="$color10">{s.why}</Text> : null}
    </YStack>
  );
}

// ------------------------------------------------------------------------------------------------- a line's page
function LinePage({ line, st, tick, making, note, onPlay, onStop }: {
  line: BookLine; st: Standing; tick: number; making: boolean; note: string | null;
  onPlay: (line: BookLine, song: LineSong, mode: "music" | "whole") => void; onStop: () => void;
}) {
  const song = useMemo(() => songOfLine(line), [line]);
  const [w, setW] = useState(0);
  const n = line.forms.length, wide = w >= WIDE_AT && n > 1, ARROW = 30;
  const sprite = Math.max(48, Math.min(96, Math.floor((w - (n - 1) * ARROW) / n) - 16));
  const sung = st.at !== null || making;
  return (
    <YStack gap={12} paddingTop={6} onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}>
      {/* the forms side by side, an arrow between each two: lit as each sings, dancing a little; the arrow lit in its chorus */}
      <XStack alignItems="center" justifyContent="center">
        {line.forms.map((f, i) => (
          <XStack key={f.species} alignItems="center" flex={wide ? 1 : undefined} justifyContent="center">
            {i ? <Arrow lit={arrowLit(song, st, i - 1)} ink={noteColours(song.verses[i]?.tonic ?? 0)[0]} /> : null}
            <YStack flex={1} alignItems="center" gap={2}>
              <Dancer f={f} size={w ? sprite : 72} lit={formLit(song, st, i)} ink={noteColours(song.verses[i]?.tonic ?? 0)[0]} bpm={song.verses[i]?.bpm ?? 96} />
              <Text fontFamily="$mono" fontSize={11} letterSpacing={0.5} color={f.heard ? "$color12" : "$color8"} numberOfLines={1}>
                {`${String(f.number).padStart(3, "0")} ${f.name}`}
              </Text>
            </YStack>
          </XStack>
        ))}
      </XStack>
      {/* each verse's staff and quote under its form -- side by side where there is room, else one under another */}
      {wide ? (
        <XStack gap={ARROW}>
          {line.forms.map((f, i) => (
            <YStack key={f.species} flex={1} minWidth={0}>
              <Verse f={f} part={song.verses[i]} st={st} slot={slotOfForm(song, i)} tick={tick} />
            </YStack>
          ))}
        </XStack>
      ) : (
        <YStack gap={12}>
          {song.slots.map((s, k) => s.kind === "verse"
            ? <Verse key={k} f={line.forms[s.form]} part={song.parts[k]} st={st} slot={k} tick={tick} named={n > 1} />
            : <Chorus key={k} part={song.parts[k]} st={st} slot={k} />)}
        </YStack>
      )}
      {wide ? song.slots.map((s, k) => (s.kind === "chorus" ? <Chorus key={k} part={song.parts[k]} st={st} slot={k} /> : null)) : null}
      {/* the whole song beneath, its notes coloured and moving as it plays */}
      <YStack gap={6} paddingTop={6} borderTopWidth={1} borderTopColor="$color5">
        <Eyebrow>{WORDS.wholeSong}</Eyebrow>
        <SongStaves parts={song.verses} shares={song.shares} at={st.at} g={6} />
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          {sung ? <Action label={WORDS.stop} onPress={onStop} />
            : <><Action label={WORDS.music} onPress={() => onPlay(line, song, "music")} />
                <Action label={WORDS.whole} onPress={() => onPlay(line, song, "whole")} /></>}
        </XStack>
        {note ? <Small color="$color8">{note}</Small> : null}
      </YStack>
    </YStack>
  );
}

// a form: its sprite, its glow (bright as it sings, a soft glow it keeps after), dancing a little to its verse's beat
function Dancer({ f, size, lit, ink, bpm }: { f: BookForm; size: number; lit: Lit; ink: string; bpm: number }) {
  const glow = useRef(new Animated.Value(0)).current, beat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(glow, { toValue: lit === "singing" ? 1 : lit === "glow" ? 0.38 : 0, duration: lit === "singing" ? 260 : 1100,
                            easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [lit, glow]);
  useEffect(() => {
    if (lit !== "singing") { beat.stopAnimation(); beat.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(beat, { toValue: 1, duration: (2 * 60000) / Math.max(40, bpm), easing: Easing.linear, useNativeDriver: true }));
    beat.setValue(0); loop.start();
    return () => loop.stop();
  }, [lit, bpm, beat]);
  const halo = size * 1.25;
  const sway = beat.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ["0deg", "6deg", "0deg", "-6deg", "0deg"] });
  const hop = beat.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -size * 0.06, 0, -size * 0.06, 0] });
  return (
    <View style={{ width: halo, height: halo, alignItems: "center", justifyContent: "center" }}>
      <Animated.View pointerEvents="none" style={{ position: "absolute", width: halo, height: halo, borderRadius: halo / 2, backgroundColor: ink,
                                                  opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.5] }) }} />
      <Animated.View pointerEvents="none" style={{ position: "absolute", width: halo * 0.78, height: halo * 0.78, borderRadius: halo, backgroundColor: ink,
                                                  opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }} />
      <Animated.View style={{ opacity: f.heard ? 1 : 0.22, transform: [{ translateY: hop }, { rotate: sway }] }}>
        <Art path={`/art/species/${f.species}.png`} size={size} />
      </Animated.View>
    </View>
  );
}

function Arrow({ lit, ink }: { lit: Lit; ink: string }) {
  return (
    <Text fontSize={22} fontWeight="800" paddingHorizontal={4} color={lit === "rest" ? "$color8" : ink}
          opacity={lit === "singing" ? 1 : lit === "glow" ? 0.7 : 1}
          textShadowColor={lit === "singing" ? ink : "transparent"} textShadowRadius={lit === "singing" ? 10 : 0}>→</Text>
  );
}

// a verse: its staff, then its quote in large quote marks, as far as a summon has filled it
function Verse({ f, part, st, slot, tick, named = false }: { f: BookForm; part: SongPart | undefined; st: Standing; slot: number; tick: number; named?: boolean }) {
  if (!part) return null;
  const ink = noteColours(part.tonic)[0], sung = sungOf(st, slot);
  const words = wordsSung(part, f.share), whole = f.heard && f.share >= 1;
  return (
    <YStack gap={6}>
      {named ? <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color={ink}>{`${String(f.number).padStart(3, "0")} ${f.name}`}</Text> : null}
      <SongStaff part={part} share={f.share} sung={sung} g={5} />
      {f.heard ? (
        <XStack gap={4} alignItems="flex-start">
          <Quote ink={ink} />
          <Text flex={1} fontSize={17} lineHeight={25} color="$color12" paddingTop={6}>
            {words.map((w, j) => {
              const shown = sung === null || sung === Infinity || (sung >= 0 && w.note <= sung);
              return (
                <Text key={j} opacity={shown ? 1 : 0.28} fontWeight={w.clear ? "600" : "400"}
                      color={w.clear ? noteColours(part.notes[w.note]?.[0] ?? 60)[0] : scrambledInk(w, tick, j)}>
                  {(j ? " " : "") + (w.clear ? w.word : scrambled(w.word, tick, slot * 64 + j))}
                </Text>
              );
            })}
          </Text>
          <Quote ink={ink} close />
        </XStack>
      ) : <Small color="$color8">{WORDS.notYet}</Small>}
      {f.heard && f.words !== "quotation" ? <Text fontSize={11} color="$color8" fontStyle="italic">{f.words === "entry" ? WORDS.entry : WORDS.placeholder}</Text> : null}
      {whole ? <XStack gap={8} flexWrap="wrap"><VoiceButton text={wordsOf(part)} voice={`daemon:${f.species}`} /></XStack> : null}
    </YStack>
  );
}

// the hidden chorus, its words in italics between the verses (T-613)
function Chorus({ part, st, slot }: { part: SongPart | undefined; st: Standing; slot: number }) {
  if (!part) return null;
  const sung = sungOf(st, slot), now = st.at?.part === slot;
  return (
    <YStack gap={2} paddingLeft={14} borderLeftWidth={2} borderLeftColor={now ? noteColours(part.tonic)[0] : "$color6"}>
      <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} color="$color9">{WORDS.chorus}</Text>
      <Text fontSize={16} lineHeight={23} fontStyle="italic" color="$color11">
        {wordsSung(part, 1).map((w, j) => (
          <Text key={j} opacity={sung === null || sung === Infinity || (sung >= 0 && w.note <= sung) ? 1 : 0.3}
                color={noteColours(part.notes[w.note]?.[0] ?? 60)[0]}>{(j ? " " : "") + w.word}</Text>
        ))}
      </Text>
    </YStack>
  );
}

// large quote marks, as artistic books of quotations have them (T-600)
function Quote({ ink, close = false }: { ink: string; close?: boolean }) {
  return <Text fontSize={40} lineHeight={40} fontWeight="800" color={ink} opacity={0.85} alignSelf={close ? "flex-end" : "flex-start"}>{close ? "”" : "“"}</Text>;
}
function Quotes({ size }: { size: number }) {
  return (
    <XStack>
      {[0, 4, 7].map((pc, i) => <Text key={i} fontSize={size} lineHeight={size} fontWeight="800" color={noteColours(pc)[0]} marginLeft={i ? -size * 0.28 : 0}>“</Text>)}
    </XStack>
  );
}

// symbols where the word stands, as many as it has letters, drawn again each tick (as Summoned.tsx draws them)
function scrambled(word: string, tick: number, seed: number) {
  let out = "";
  for (let k = 0; k < word.length; k++) {
    let h = (Math.imul(seed + 1, 374761393) + Math.imul(k + 1, 668265263) + Math.imul(tick + 1, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519 | 0);
    out += GLYPHS[((h ^ (h >>> 13)) >>> 0) % GLYPHS.length];
  }
  return out;
}
function scrambledInk(w: SungWord, tick: number, j: number) {
  const c = w.candidates.length ? w.candidates[(tick + j) % w.candidates.length] : 60;
  return noteColours(c)[0];
}

// its cover on the shelf: large quote marks in the twelve notes' colours, and its name
export function QuotationsCover({ w, h }: { w: number; h: number }) {
  const s = h / 320;
  return (
    <YStack position="relative" width={w} height={h} backgroundColor="#1d1a28" alignItems="center" justifyContent="space-between"
            paddingVertical={22 * s} paddingHorizontal={10 * s}>
      <Quotes size={Math.round(92 * s)} />
      <Text fontFamily="$mono" fontSize={Math.max(8, Math.round(14 * s))} lineHeight={Math.max(10, Math.round(19 * s))} fontWeight="800"
            letterSpacing={1} color="#f3e6c4" textAlign="center">{WORDS.title}</Text>
      <XStack width="86%" height={Math.max(4, 8 * s)} borderRadius={2} overflow="hidden">
        {Array.from({ length: 12 }, (_, pc) => <YStack key={pc} flex={1} backgroundColor={noteColours(pc)[noteColours(pc).length - 1]} />)}
      </XStack>
    </YStack>
  );
}
