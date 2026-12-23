// C-674 (C-673; the user, 2026-11-30): THE AETHER -- the household's own cloud, as its own tab. In old thought daemons
// lived in the aether, between earth and sky; here it holds five pages, one at a time under its header:
//
//   THE HOARD        the household's files and your own, its daemons, JOBS and CREATIONS (Hoard.tsx, C-596, C-639, C-641)
//   FIND MY DAEMON   where each of your daemons is; PLAY A SOUND and LOST (FindMy.tsx, C-642, C-675)
//   SHARED           what others have shared with you, and what you have shared, in one place (below)
//   FRIENDS          friends by invite code, to share with by name (Friends.tsx, C-644)
//   LATELY           C-680: what was put in or shared in the household, and its ROOM -- each member's, the hub's (Lately.tsx)
//
// PLACES no longer has THE HOARD's card: it is here. A phone hosting on its own has no hub, and so no AETHER. Every
// word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { looksOf, sizeSaid, type Looks } from "../../../server/src/hoard/rules";
import { filesOf, notYet, type Held } from "../../platform/hoard";
import { ALONE } from "../../platform/net";
import { usePlace } from "../../state/place";
import { Card, Choice, Eyebrow, Segments, Small, whenSaid } from "../../shared/ui/ui";
import { FindMyPage } from "./FindMy";
import { FriendsPage } from "./Friends";
import { LatelyPage } from "./Lately";   // C-680
import { HoardScreen } from "./Hoard";
import { FileView } from "./HoardFile";
import { capsuleShort, sharedShort } from "./HoardParts";

type Part = "hoard" | "find" | "shared" | "friends" | "lately";
const PARTS: [Part, string][] = [["hoard", "THE HOARD"], ["lately", "LATELY"], ["find", "FIND MY DAEMON"], ["shared", "SHARED"], ["friends", "FRIENDS"]];

// ---- SHARED: with you, and by you ----
const GLYPH: Record<Looks, string> = { audio: "♪", video: "▶", text: "¶", image: "▣", other: "◇" };
function Row({ f, onPress }: { f: Held; onPress: () => void }) {
  return (
    <XStack gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" cursor="pointer" role="button" onPress={onPress}>
      <YStack width={34} height={34} borderRadius={6} backgroundColor="$color3" alignItems="center" justifyContent="center">
        <Text fontSize={16} color="$color11">{GLYPH[looksOf(f.mime)]}</Text>
      </YStack>
      <YStack flex={1}>
        <Text fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{f.name}</Text>
        <Small color="$color10">{capsuleShort(f) || [sizeSaid(f.size), whenSaid(new Date(f.added).toISOString()), f.mine ? `shared with ${sharedShort(f)}` : `from ${f.ownerName}`].join(" · ")}</Small>
      </YStack>
      <Text fontFamily="$mono" fontSize={14} color="$color9">›</Text>
    </XStack>
  );
}
type Way = "with" | "by";
function SharedPage({ ink }: { ink: string }) {
  const [way, setWay] = usePlace<Way>("aether.shared.way", "with");
  const [files, setFiles] = useState<Held[] | null>(null), [said, setSaid] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => {
    filesOf("all").then((l) => { setFiles(l); setSaid(""); }).catch((e) => setSaid(notYet(e) ? "This hub has no HOARD yet. Update it (the hub's deploy), then come back." : (e as Error).message));
  }, []);
  useEffect(load, [load]);
  const all = files ?? [];
  const opened = open ? all.find((f) => f.id === open) ?? null : null;
  if (opened) return (
    <FileView key={opened.id} f={opened} all={all} ink={ink} onBack={() => setOpen(null)} onOpen={setOpen}
              onChanged={() => load()} onRemoved={() => { setOpen(null); load(); }} onJobs={() => setOpen(null)} />
  );
  // what others shared with you (not the household's hoard, which is everyone's); what you shared and is shared still
  const withMe = all.filter((f) => !f.mine && f.place !== "household");
  const byMe = all.filter((f) => f.mine && f.place !== "household" && f.shareNow !== "me");
  const listed = way === "with" ? withMe : byMe;
  return (
    <Card>
      <Eyebrow>{"SHARED · DRAFT"}</Eyebrow>
      <Choice<Way> value={way} ink={ink} onPick={setWay} options={[["with", `WITH ME${withMe.length ? ` · ${withMe.length}` : ""}`], ["by", `BY ME${byMe.length ? ` · ${byMe.length}` : ""}`]]} />
      {!files ? <Small color="$color8">{said || "…"}</Small>
        : listed.length ? listed.map((f) => <Row key={f.id} f={f} onPress={() => setOpen(f.id)} />)
        : <Small>{way === "with" ? "Nobody has shared a file of their own with you yet." : "You have not shared a file of your own with anyone. Open one in THE HOARD to share it."}</Small>}
      <Small color="$color10">The household's hoard is everyone's, so it is not listed here: THE HOARD, THE HOUSEHOLD'S.</Small>
    </Card>
  );
}

export function AetherScreen({ ink }: { ink: string }) {
  const [part, setPart] = usePlace<Part>("aether.part", "hoard");
  if (ALONE) return (
    <Card><Eyebrow>THE AETHER</Eyebrow><Small>THE AETHER is kept by a hub, and this phone is on its own. Pair with a companion in SETTINGS to use it.</Small></Card>
  );
  return (
    <YStack gap={14}>
      <YStack gap={4} paddingTop={4}>
        <Text fontFamily="$mono" fontSize={11} letterSpacing={3} color="$color9">THE AETHER</Text>
        <Text fontSize={15} lineHeight={21} color="$color11">The household's own cloud. In old thought daemons lived in the aether, between earth and sky.</Text>
      </YStack>
      <Segments<Part> value={part} onChange={setPart} options={PARTS} />
      {part === "hoard" ? <HoardScreen ink={ink} /> : null}
      {part === "find" ? <FindMyPage ink={ink} /> : null}
      {part === "shared" ? <SharedPage ink={ink} /> : null}
      {part === "friends" ? <FriendsPage ink={ink} /> : null}
      {part === "lately" ? <LatelyPage ink={ink} /> : null}
    </YStack>
  );
}
