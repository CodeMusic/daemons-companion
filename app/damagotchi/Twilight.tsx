// C-562 (the user, 2026-11-24): TWILIGHT asks where your mind is before it starts. You tap the beat of a song you know,
// from memory -- one your daemons sing, since those have a tempo of their own to be held against -- and tapping it faster
// or slower than it goes sets the drift's first beat; or your heart, where a watch has it; or skip. The song's own tempo is
// told only after, and only then may it be heard, or it would not be from memory. The numbers are psyche/twilight.ts's.
// What was found lasts an hour, on this phone only. Every word DRAFT.
import { useMemo, useRef, useState } from "react";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { Pressable } from "../shared/pad/native";
import { api } from "../platform/net";
import { canReadHeart, latestHeart } from "../platform/heart";
import { songOf } from "../../server/src/damagotchi/ownsong";
import { bandWord, stagesOfFile, type Stage } from "../../server/src/psyche/drift";
import { heartStart, pace, songStart, START, tempoOf, twilightFile } from "../../server/src/psyche/twilight";
import { useSinging } from "../shared/ui/staff";
import { ListenControl } from "../shared/ui/listenControl";
import { Action, Card, Eyebrow, Small } from "../shared/ui/ui";
import type { Made } from "./ReverieMake";

/** Where your mind was found to be: the beat to begin at, and why, in a line. */
export type MindNow = { start: number; said: string; at: number };
const LASTS_MS = 60 * 60_000;
let found: MindNow | null = null;
export const mindNow = () => (found && Date.now() - found.at < LASTS_MS ? found : null);

export type Singer = { slot: number; nickname?: string; species?: number };
const word = (r: number) => (r > 1.03 ? "faster than it goes" : r < 0.97 ? "slower than it goes" : "just as it goes");

export function TwilightCheck({ party, ink, chart, onDone, onMade }:
  { party: Singer[]; ink?: string; chart: (stages: Stage[]) => React.ReactNode; onDone: (m: MindNow) => void; onMade: (m: Made) => void }) {
  // a song a daemon of the party sings: its own verse, the one it is learning now
  const songs = useMemo(() => party.flatMap((d) => {
    const own = d.species === undefined ? undefined : songOf(d.species).at(-1);
    return own ? [{ slot: d.slot, name: (d.nickname || own.name).toUpperCase(), part: own, species: d.species! }] : [];
  }), [party]);
  const [slot, setSlot] = useState<number | null>(null);
  const song = songs.find((x) => x.slot === slot) ?? songs[0];
  const taps = useRef<number[]>([]);
  const [count, setCount] = useState(0), [mind, setMind] = useState<(MindNow & { tapped?: boolean }) | null>(null);
  const [note, setNote] = useState(""), [writing, setWriting] = useState(false);
  const sung = useSinging();

  const tap = () => {
    if (!song) return;
    taps.current.push(Date.now());
    setCount((n) => n + 1);
    const bpm = tempoOf(taps.current);
    if (bpm === null) return;
    const start = songStart(bpm, song.part.bpm);
    setMind({ start, at: Date.now(), tapped: true, said: `You tapped ${song.name}'s song ${word(pace(bpm, song.part.bpm))}: ${bpm} beats a minute, and it goes at ${song.part.bpm}.` });
  };
  const again = () => { sung.hush(); taps.current = []; setCount(0); setMind(null); setNote(""); };
  const heart = async () => {
    setNote("");
    const bpm = await latestHeart().catch(() => null);
    if (bpm === null) { setNote("No heart rate from the last half hour. Tap a song, or skip."); return; }
    setMind({ start: heartStart(bpm), at: Date.now(), said: `Your heart is at ${bpm} beats a minute.` });
  };
  const keep = (m: MindNow) => { sung.hush(); return (found = { start: m.start, said: m.said, at: Date.now() }); };
  const done = (m: MindNow) => onDone(keep(m));
  // a TWILIGHT drift of a mind's own, written from here (C-554's MAKE)
  const write = async () => {
    if (!mind) return;
    setWriting(true); setNote("");
    // kept first: where no mind answers, TWILIGHT itself is chosen, and it begins from here all the same
    try { const m = keep(mind); onMade(await api<Made>("/api/reverie/make", { side: "you", kind: "sleep", twilight: m.start })); }
    catch (e) { setNote((e as Error).message); }
    finally { setWriting(false); }
  };
  const key = song ? `twilight-${song.slot}` : "";
  return (
    <Card>
      <Eyebrow>{"TWILIGHT · WHERE IS YOUR MIND? · DRAFT"}</Eyebrow>
      {song ? <Small>{"Hear a song you know in your head, and tap its beat. If your mind is running, you will tap it fast, and the drift begins high; if it is slow already, it begins low."}</Small>
        : <Small>{"Your daemons' songs are what you tap here, and there is no daemon in your party yet. Skip it, and it begins as THE TWILIGHT GATE does."}</Small>}
      {songs.length > 1 ? (
        <XStack gap={6} flexWrap="wrap" marginTop={4}>
          {songs.map((x) => (
            <Text key={x.slot} fontFamily="$mono" fontSize={12} letterSpacing={1} paddingHorizontal={8} paddingVertical={4} borderRadius={6} borderWidth={1}
                  borderColor={x === song ? "$color12" : "$color6"} color="$color12" cursor="pointer" role="button"
                  onPress={() => { again(); setSlot(x.slot); }}>{`${x.name}'S SONG`}</Text>
          ))}
        </XStack>
      ) : null}
      {song ? (   // the pad answers the finger going down, not up: the beat is where it lands
        <Pressable accessibilityRole="button" accessibilityLabel="Tap the beat here" onPressIn={tap} style={{ marginTop: 8 }}>
          {({ pressed }) => (
            <YStack height={132} borderRadius={14} alignItems="center" justifyContent="center" backgroundColor={pressed ? "$color8" : "$color3"}
                    borderWidth={1.5} borderColor="$color8">
              <Text fontFamily="$mono" fontSize={20} fontWeight="800" letterSpacing={3} color="$color12">{count ? "TAP" : "TAP ITS BEAT"}</Text>
              <Text fontFamily="$mono" fontSize={12} color="$color11">
                {mind?.tapped ? "Go on, or stop when it feels right" : count ? `${Math.max(1, 5 - count)} more` : `${song.name}'s song, from memory`}</Text>
            </YStack>
          )}
        </Pressable>
      ) : null}
      {mind ? (
        <YStack gap={6} marginTop={6}>
          <Small color="$color12">{mind.said}</Small>
          <Text fontFamily="$mono" fontSize={15} fontWeight="700" color="$color12">{`It begins at ${mind.start} Hz, in ${bandWord(mind.start)}.`}</Text>
          {chart(stagesOfFile(twilightFile(mind.start), 180))}
          {mind.tapped && song ? (
            <XStack><ListenControl label="HEAR IT AS IT GOES" phase={sung.singing === key ? sung.phase : null} ink={ink ?? "#fbfaf6"}
                                   onListen={() => sung.sing(key, [song.part], [1], 0, { species: song.species })} onStop={sung.hush} /></XStack>
          ) : null}
          <XStack gap={8} flexWrap="wrap">
            <Action label="BEGIN FROM HERE" ink={ink} onPress={() => done(mind)} />
            <Action label={writing ? "WRITING IT…" : "HAVE ONE WRITTEN FROM HERE"} ink={ink} onPress={writing ? () => {} : write} />
          </XStack>
        </YStack>
      ) : null}
      {sung.failed ? <Small color="$color8">{sung.failed}</Small> : null}
      {note ? <Small color="$color10">{note}</Small> : null}
      <XStack gap={18} flexWrap="wrap" marginTop={8}>
        {count || mind ? <Quiet label="START AGAIN" onPress={again} /> : null}
        {canReadHeart() ? <Quiet label="USE MY HEART RATE" onPress={heart} /> : null}
        <Quiet label="SKIP" onPress={() => done({ start: START.skipped, said: "It begins as THE TWILIGHT GATE does.", at: Date.now() })} />
      </XStack>
      {canReadHeart() ? <Small color="$color10">{"Your heart rate is read from Health when you press it, and stays on this phone."}</Small> : null}
    </Card>
  );
}
const Quiet = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color="$color11" cursor="pointer" role="button" paddingVertical={6} onPress={onPress}>{label}</Text>
);
