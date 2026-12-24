// PAIR A PHONE, and the relay from away (C-53, C-56). (C-753: out of Settings.tsx.)
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { Input, Text, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { Action, Card, Eyebrow, Pending, Small } from "../../shared/ui/ui";

const PAIR_H: [number, number] = [181, 161], RELAY_H: [number, number] = [306, 266];

// ---- C-53, on the site: open the companion to the network, show a code, see and forget paired phones ----
export function PairCard({ ink }: { ink: string }) {
  const [net, setNet] = useState<{ open: boolean; now: boolean; address: string | null; name?: string | null; tailnet?: string | null; port: number } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [phones, setPhones] = useState<{ name: string; paired: string; seen: string | null }[]>([]);
  const load = useCallback(() => {
    api<typeof net>("/api/settings/network").then(setNet).catch(() => {});
    api<typeof phones>("/api/pair/phones").then(setPhones).catch(() => {});
  }, []);
  useEffect(load, [load]);
  if (!net) return <Pending title="PAIR A PHONE" height={PAIR_H} />;   // C-344
  // the computer's own name first: it stays the same on every network, where its address does not
  const address = net.name ? `http://${net.name}:${net.port}` : net.address ? `http://${net.address}:${net.port}` : "(no network address)";
  const fallback = net.name && net.address ? `http://${net.address}:${net.port}` : null;
  return (
    <Card>
      <Eyebrow>PAIR A PHONE</Eyebrow>
      <Small>The companion app on your phone talks to this computer once it is paired. It needs the companion open to your network.</Small>
      <XStack gap={8} flexWrap="wrap" alignItems="center">
        <Action label={net.open ? "Open to my network: yes" : "Open to my network: no"} ink={ink}
                onPress={async () => { await api("/api/settings/network", { open: !net.open }); load(); }} />
      </XStack>
      {net.open !== net.now ? <Small color="$color9">Restart the companion for this to take effect (Ctrl-C, then ./bindCompanion.sh).</Small> : null}
      {net.now ? (
        <>
          <Action label="Show a code" ink={ink} onPress={async () => setCode((await api<{ code: string }>("/api/pair/code", {})).code)} />
          {code ? (
            <YStack gap={2} marginTop={4}>
              <Text fontFamily="$mono" fontSize={28} letterSpacing={6} fontWeight="700" color="$color12">{code}</Text>
              <Small>{`On the phone, type the address ${address} and this code. It works once, for ten minutes.`}</Small>
              {fallback ? <Small color="$color10">{`The name finds this computer on any Wi-Fi it shares with the phone. If the phone cannot reach it, type ${fallback} instead (that one changes with the network).`}</Small> : null}
              {net.tailnet ? <Small color="$color10">{`On your tailnet, home or away, it is http://${net.tailnet}:${net.port} -- for a phone, or for this site in any browser there.`}</Small> : null}{/* C-170, DRAFT */}
            </YStack>
          ) : null}
        </>
      ) : null}
      {phones.map((p) => (
        <XStack key={p.name} alignItems="center" gap={8} paddingVertical={2}>
          <Text flex={1} fontSize={15} color="$color12">{`${p.name}${p.seen ? "" : "  (not seen yet)"}`}</Text>
          <Action label="Forget" ink={ink} onPress={async () => setPhones(await api("/api/pair/forget", { name: p.name }))} />
        </XStack>
      ))}
    </Card>
  );
}

// ---- C-56, on the site: the way back from anywhere -- the relay on the user's n8n, and the secret it marks requests with ----
export function RelayCard({ ink }: { ink: string }) {
  const [r, setR] = useState<{ url: string | null; secret: string } | null>(null);
  const [url, setUrl] = useState(""), [said, setSaid] = useState("");
  useEffect(() => { api<NonNullable<typeof r>>("/api/settings/relay").then((x) => { setR(x); setUrl(x.url ?? ""); }).catch(() => {}); }, []);
  if (!r) return <Pending title="AWAY FROM HOME" height={RELAY_H} />;   // C-344
  const save = async (b: object) => {
    try { const x = await api<NonNullable<typeof r>>("/api/settings/relay", b); setR(x); setSaid("Saved. Paired phones learn it the next time they open at home."); }
    catch (e) { setSaid((e as Error).message); }
  };
  return (
    <Card>
      <Eyebrow>AWAY FROM HOME</Eyebrow>
      <Small>Your n8n carries the phone's requests here from anywhere (docs/REMOTE.md). Its webhook's address:</Small>
      <Input value={url} onChangeText={setUrl} placeholder="https://your-n8n/webhook/companion" autoCapitalize="none" autoCorrect={false}
             backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
      <XStack gap={8} flexWrap="wrap">
        <Action label="Save" ink={ink} onPress={() => save({ url })} />
        <Action label="New secret" ink={ink} onPress={() => save({ renew: true })} />
      </XStack>
      <Small>The relay's secret (n8n sends it as x-companion-relay):</Small>
      {/* selectable is the phone's; on the web it reached the DOM as an unknown attribute, so the web gets user-select */}
      <Text fontFamily="$mono" fontSize={13} color="$color12" {...(Platform.OS === "web" ? { userSelect: "text" } : { selectable: true })}>{r.secret}</Text>
      {said ? <Small>{said}</Small> : null}
    </Card>
  );
}
