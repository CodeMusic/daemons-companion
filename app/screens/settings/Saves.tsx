// C-215 (the user, 2026-10-28: "a future way to manage multiple saves ... maybe profiles in the app or even just a save
// selector"): YOUR SAVES -- every save the companion knows, who each is, and which one it reads now; tap another to read
// that one instead. Choosing only points the companion at a save; nothing is written. Every word is DRAFT.
import { useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { Card, Eyebrow, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { type GameId, isTesting } from "../../../server/src/game/games";
import { titleOf } from "../../game/save";

type SaveEntry = { id: string; kind: "given" | "mirror" | "kept"; label: string; current: boolean; at: string;
                   name: string; trainerId: number; playTime: string; marks: number; seen: number; place: string | null };

// C-344: asked by SETTINGS itself, so YOUR DAEMONS SAVE holds its place until this has answered too and YOUR SAVES does
// not arrive later between it and the cards below
export const useSaves = () => useApi<{ saves: SaveEntry[] }>("/api/saves");
export function SavesCard({ saves, onChosen }: { saves: ReturnType<typeof useSaves>; onChosen?: () => void }) {
  const [r, setR] = saves;
  const [said, setSaid] = useState("");
  if (!r || r.saves.length < 2) return null;               // one save: nothing to choose between
  const choose = async (e: SaveEntry) => {
    if (e.current) return;
    try { setR(await api<{ saves: SaveEntry[] }>("/api/saves/choose", { id: e.id })); setSaid(`Now reading ${e.name}'s save.`); onChosen?.(); }
    catch (x) { setSaid((x as Error).message); }
  };
  return (
    <Card gap={6}>
      <Eyebrow>YOUR SAVES</Eyebrow>
      <Small>Tap one to have the companion read it. Nothing is changed in any of them.</Small>
      {r.saves.map((e) => (
        <XStack key={e.id} gap={10} paddingVertical={8} borderTopWidth={1} borderColor="$color5" alignItems="center"
                cursor={e.current ? "default" : "pointer"} role="button" onPress={() => choose(e)}>
          <YStack width={10} height={10} borderRadius={5} backgroundColor={e.current ? "$color9" : "$color5"} />
          <YStack flex={1} gap={2}>
            <Text fontSize={15} fontWeight={e.current ? "700" : "500"} color="$color12">{`${e.name} · ${e.label}`}</Text>
            <Small>{[`played ${e.playTime}`, `${e.marks} MARKS`, `${e.seen} seen`, e.place ? `saved in ${e.place}` : null]
              .filter(Boolean).join(" · ")}</Small>
          </YStack>
          <Text fontFamily="$mono" fontSize={11} color="$color9">{e.current ? "READING" : "READ THIS ›"}</Text>
        </XStack>
      ))}
      {said ? <Small>{said}</Small> : null}
      <Small color="$color8">DRAFT</Small>
    </Card>
  );
}

// C-837: the four games' saves, and the one the companion follows -- a release, chosen here. The daemons you carry come
// out of it, so every one is home before it changes. Every word is DRAFT.
type Four = { placed: GameId | null; followed: GameId | null;
              games: { game: GameId; name: string; playTime: string; place: string | null; marks: number }[] };
export function GamesCard({ onChosen }: { onChosen?: () => void }) {
  const [r, setR] = useApi<Four>("/api/save/games");
  const [said, setSaid] = useState("");
  if (!r?.placed || !r.games?.length) return null;
  const follow = async (g: Four["games"][number]) => {
    if (g.game === r.followed || isTesting(g.game)) return;
    setSaid("One last SYNC with the game it follows now...");
    try { setR(await api<Four>("/api/save/games/follow", { game: g.game })); setSaid(`Your companion follows ${titleOf(g.game)} now.`); onChosen?.(); }
    catch (x) { setSaid((x as Error).message); }
  };
  return (
    <Card gap={6}>
      <Eyebrow>YOUR GAMES</Eyebrow>
      <Small>Each game has its own save, the same on all your devices. Your companion follows one: the daemons you carry are from it.</Small>
      {r.games.map((g) => {
        const on = g.game === r.followed, can = !on && !isTesting(g.game);
        return (
          <XStack key={g.game} gap={10} paddingVertical={8} borderTopWidth={1} borderColor="$color5" alignItems="center"
                  cursor={can ? "pointer" : "default"} role={can ? "button" : undefined} onPress={can ? () => follow(g) : undefined}>
            <YStack width={10} height={10} borderRadius={5} backgroundColor={on ? "$color9" : "$color5"} />
            <YStack flex={1} gap={2}>
              <Text fontSize={15} fontWeight={on ? "700" : "500"} color="$color12">{titleOf(g.game)}</Text>
              <Small>{[g.name, `played ${g.playTime}`, `${g.marks} MARKS`, g.place ? `saved in ${g.place}` : null].filter(Boolean).join(" · ")}</Small>
            </YStack>
            <Text fontFamily="$mono" fontSize={11} color="$color9">{on ? "FOLLOWED" : can ? "FOLLOW THIS ›" : ""}</Text>
          </XStack>
        );
      })}
      {said ? <Small>{said}</Small> : null}
      <Small color="$color8">DRAFT</Small>
    </Card>
  );
}
