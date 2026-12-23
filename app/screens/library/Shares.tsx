// CONTENT SHARES (C-589). (C-753: out of Library.tsx.)
import { Linking } from "react-native";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { Action, Card, Eyebrow, linkLabel, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";

// C-589 (the user, 2026-11-26: "I like the QR codes we embedded ... a list of the content share -- and a link to the
// files"): CONTENT SHARES -- each QR code the game's pages end on, once, with where it goes (the hub's /api/shares). The
// pages that carry it are named once found; an address the list cannot read is shown, never opened. DRAFT.
type ShareT = { name: string; kind: "song" | "post" | "text" | "episode" | "link"; where: string; url: string | null;
                found: string[]; unfound: number; book: string };
const SHARE_KIND: Record<ShareT["kind"], string> = { song: "A SONG", post: "A POST", text: "THE TEXT", episode: "AN EPISODE", link: "A LINK" };
export function SharesBook() {
  const [d] = useApi<{ shares: ShareT[] }>("/api/shares");
  if (!d) return <Small>Reading your save…</Small>;
  const shares = d.shares ?? [];
  return (
    <Card>
      <Eyebrow>CONTENT SHARES</Eyebrow>
      <Small>{`${shares.length} QR codes end the game's pages; each opens one of these.`}</Small>
      {shares.map((s, i) => (
        <YStack key={s.url ?? `${s.name}-${i}`} borderTopWidth={1} borderColor="$color5" paddingVertical={10} gap={4}>
          <XStack alignItems="center" justifyContent="space-between" gap={10}>
            <YStack flex={1}>
              <Text fontFamily="$mono" fontSize={15} fontWeight="700" letterSpacing={1} color="$color12">{s.name}</Text>
              <Small>{`${SHARE_KIND[s.kind] ?? "A LINK"}${s.where ? ` · ${s.where}` : ""} · ${s.book}`}</Small>
              <Small>{[s.found.length ? `On ${s.found.join(", ")}` : "",
                       s.unfound ? `${s.unfound} ${s.unfound === 1 ? "page" : "pages"} not found yet` : ""].filter(Boolean).join("; ")}</Small>
            </YStack>
            {s.url ? <Action label={linkLabel(s.url)} onPress={() => { Linking.openURL(s.url!).catch(() => {}); }} />
                   : <Small>No address to open</Small>}
          </XStack>
        </YStack>
      ))}
    </Card>
  );
}
