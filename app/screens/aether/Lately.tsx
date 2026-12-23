// C-680 (the user, 2026-12-01): THE AETHER's LATELY, with its ROOM above it.
//
//   ROOM     how much THE HOARD holds and has free; each member's own hoard and the household's, by name; what RECENTLY
//            DELETED still keeps; and the hub's own disk, as the hub reads it
//   LATELY   what was put in, made or shared where someone besides its owner may open it -- the household's hoard, a
//            share -- the latest first, and only what you may open. Never who opened or read what.
//
// An item opens its file in THE HOARD's own page. Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { sizeSaid } from "../../../server/src/hoard/rules";
import { filesOf, latelyOf, notYet, roomNow, type Held, type Lately, type Room } from "../../platform/hoard";
import { Card, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";
import { FileView } from "./HoardFile";

const OLDER = "This hub cannot say this yet. Update it (the hub's deploy), then come back.";
const WHAT: Record<Lately["what"], string> = { added: "put in", made: "made", shared: "shared" };
function latelySaid(e: Lately): string {
  const who = e.mine ? "You" : e.by;
  const where = e.place === "household" ? "the household's hoard" : e.share === "household" ? "the household" : e.share === "friends" ? "friends" : e.share === "friend" ? "a friend" : "";
  if (e.what === "shared") return `${who} shared it with ${where || "others"}.`;
  return `${who} ${WHAT[e.what]} it${e.place === "household" ? " in the household's hoard" : where ? `, shared with ${where}` : ""}.`;
}

// a bar of how full something is
function Bar({ part, ink }: { part: number; ink: string }) {
  return (
    <YStack height={6} borderRadius={3} backgroundColor="$color4" overflow="hidden">
      <YStack height={6} width={`${Math.round(Math.max(0, Math.min(1, part)) * 100)}%`} backgroundColor={ink} />
    </YStack>
  );
}

export function RoomCard({ ink }: { ink: string }) {
  const [r, setR] = useState<Room | null>(null), [said, setSaid] = useState("");
  useEffect(() => { roomNow().then(setR).catch((e) => setSaid(notYet(e) ? OLDER : (e as Error).message)); }, []);
  return (
    <Card>
      <Eyebrow>{"ROOM · DRAFT"}</Eyebrow>
      {!r ? <Small color="$color8">{said || "…"}</Small> : (<>
        <Small color="$color12">{r.capacity > 0 ? `${sizeSaid(r.used)} of ${sizeSaid(r.capacity)} used: ${sizeSaid(r.free)} free.` : "No machine offers THE HOARD any room yet."}</Small>
        {r.capacity > 0 ? <Bar part={r.used / r.capacity} ink={ink} /> : null}
        {r.members.map((m) => (
          <XStack key={`${m.name}${m.mine}`} gap={10} justifyContent="space-between" paddingTop={4}>
            <Text fontSize={14} color="$color12" flex={1} numberOfLines={1}>{m.mine ? "Your own hoard" : `${m.name}'s own`}</Text>
            <Small color="$color10">{`${sizeSaid(m.bytes)} · ${m.files} file${m.files === 1 ? "" : "s"}`}</Small>
          </XStack>
        ))}
        <XStack gap={10} justifyContent="space-between">
          <Text fontSize={14} color="$color12" flex={1}>The household's</Text>
          <Small color="$color10">{`${sizeSaid(r.household.bytes)} · ${r.household.files} file${r.household.files === 1 ? "" : "s"}`}</Small>
        </XStack>
        {r.kept ? <Small color="$color10">{`${sizeSaid(r.kept)} is kept for what is in RECENTLY DELETED.`}</Small> : null}
        {r.hub ? <Small color="$color10">{`The hub's own disk: ${sizeSaid(r.hub.free)} free of ${sizeSaid(r.hub.total)}.`}</Small> : null}
      </>)}
    </Card>
  );
}

export function LatelyPage({ ink }: { ink: string }) {
  const [list, setList] = useState<Lately[] | null>(null), [said, setSaid] = useState("");
  const [files, setFiles] = useState<Held[]>([]), [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => {
    latelyOf().then((l) => { setList(l); setSaid(""); }).catch((e) => setSaid(notYet(e) ? OLDER : (e as Error).message));
    filesOf("all").then(setFiles).catch(() => {});
  }, []);
  useEffect(load, [load]);
  const opened = open ? files.find((f) => f.id === open) ?? null : null;
  if (opened) return (
    <FileView key={opened.id} f={opened} all={files} ink={ink} onBack={() => setOpen(null)} onOpen={setOpen}
              onChanged={() => load()} onRemoved={() => { setOpen(null); load(); }} onJobs={() => setOpen(null)} />
  );
  return (
    <YStack gap={14}>
      <RoomCard ink={ink} />
      <Card>
        <Eyebrow>{"LATELY · DRAFT"}</Eyebrow>
        <Small color="$color10">What was put in, made or shared in the household, the latest first: only what you may open. Nobody is told what you open or read.</Small>
        {!list ? <Small color="$color8">{said || "…"}</Small>
          : list.length ? list.map((e) => (
            <XStack key={`${e.id}${e.what}`} gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" cursor="pointer" role="button"
                    onPress={() => (files.some((f) => f.id === e.id) ? setOpen(e.id) : undefined)}>
              <YStack flex={1}>
                <Text fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{e.name}</Text>
                <Small color="$color10">{`${latelySaid(e)} ${whenSaid(new Date(e.at).toISOString())}`}</Small>
              </YStack>
              <Text fontFamily="$mono" fontSize={14} color="$color9">›</Text>
            </XStack>
          )) : <Small>Nothing has been put in or shared in the household yet.</Small>}
      </Card>
    </YStack>
  );
}
