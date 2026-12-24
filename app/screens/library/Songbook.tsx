// The SONGBOOK. (C-753: out of Library.tsx.)
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { songSound } from "../../sound/songSound";
import { Notebook } from "../../state/types";
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { PlayBook } from "./Play";
import { SongStaff } from "./Notebook";

// C-156 (the user, 2026-10-18: "songbook should have a section in library where u see the color notes and can ... play to
// hear ones you've learned"): every song the save has learned, its key and motif on the staff in their colours, and PLAY
// for it on the square wave the boards use, each note held as the game holds it (notebook.json's frames). DRAFT.
export function SongbookBook() {
  const [n] = useApi<Notebook>("/api/notebook");
  const player = useAudioPlayer(null);
  const [playing, setPlaying] = useState<string | null>(null);
  if (!n) return <Small>Reading your save…</Small>;
  const songs = n.sections.find((s) => s.name === "SONGBOOK")?.pages.filter((p) => p.kind === "song" && p.notes?.length) ?? [];
  const play = async (p: (typeof songs)[number]) => {
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
      player.replace({ uri: songSound(p.title, p.notes!, p.frames) }); player.play();
      setPlaying(p.title);
      const ms = (p.frames ?? []).reduce((a, f) => a + f, 0) * 1000 / 60 || p.notes!.length * 300;
      setTimeout(() => setPlaying((t) => (t === p.title ? null : t)), ms + 200);
    } catch { setPlaying(null); }
  };
  return (
    <YStack gap={14}>
    <PlayBook />{/* T-426: the save's own instrument, played here */}
    <Card>
      <Eyebrow>SONGBOOK</Eyebrow>
      {!songs.length ? <Small>The songs you learn in the game are kept here, to see and to hear.</Small> : songs.map((p) => (
        <YStack key={p.title} borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={4}>
          <XStack alignItems="center" justifyContent="space-between" gap={10}>
            <YStack flex={1}>
              <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">{p.title}</Text>
              {p.about ? <Small>{p.about}</Small> : null}
            </YStack>
            <Action label={playing === p.title ? "♪ …" : "LISTEN"} onPress={() => play(p)} />{/* T-426: PLAY is the instrument's now */}
          </XStack>
          <SongStaff keyName={p.key!} notes={p.notes!} colours={n.keyColours} outline={n.outline} />
        </YStack>
      ))}
    </Card>
    </YStack>
  );
}
