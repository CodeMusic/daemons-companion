// The daemons met nearby, and the MEETINGS kept (C-15). (C-753: out of Daemon.tsx.)
import { useCallback, useEffect, useState } from "react";
import { Input, Text, XStack, YStack } from "../shared/pad/controls";
import { ACTS, castLine } from "../state/data";
import { api, MEETING } from "../platform/net";
import { Cast, Listen, Meeting, Message } from "../state/types";
import { Action, Art, Card, Eyebrow, Small, whenSaid } from "../shared/ui/ui";
import { useApi } from "../platform/useApi";

export function NearbyCard({ ink }: { ink: string }) {
  const [items, setItems] = useState<Cast[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => { api<{ items: Cast[] }>("/api/broadcasts").then((r) => setItems(r.items)).catch(() => {}); }, []);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);
  // C-141: while NEARBY is open the phone also listens by Bluetooth, and a send goes out as the boards' pieces too
  useEffect(() => { MEETING?.listenForCasts(true); return () => { MEETING?.listenForCasts(false); }; }, []);
  const send = async (body: object) => {
    try {
      const r = await api<{ cast?: { id: string; kind: "say" | "act" | "reply"; species: number; name: string; text?: string; act?: string; replyTo?: string } }>("/api/broadcast", body);
      if (r?.cast) MEETING?.burst(r.cast);
      setNote(""); load();
    }
    catch (e) { setNote((e as Error).message); }                 // e.g. no daemon is away to say it
  };
  const answered = (id: string) => items.some((o) => o.replyTo === id && o.mine);
  return (
    <Card>
      <Eyebrow>NEARBY</Eyebrow>
      {items.length ? items.slice(-8).map((c) => (
        <XStack key={c.id} alignItems="center" gap={8} justifyContent="space-between">
          <Text flex={1} fontSize={15} lineHeight={21} color={c.mine ? "$color10" : "$color12"}>{castLine(c)}</Text>
          {c.kind === "act" && !c.mine && !answered(c.id)
            ? <Action label="Answer" ink={ink} onPress={() => send({ kind: "reply", act: c.act, replyTo: c.id })} /> : null}
        </XStack>
      )) : <Small>Nothing said yet.</Small>}
      <XStack gap={8} alignItems="center" marginTop={6}>
        <Input flex={1} value={text} maxLength={40} onChangeText={setText} placeholder="Say something to every daemon nearby"
               backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={14}
               onSubmitEditing={() => { if (text.trim()) { send({ kind: "say", text: text.trim() }); setText(""); } }} />
        <Action label="Say" ink={ink} onPress={() => { if (text.trim()) { send({ kind: "say", text: text.trim() }); setText(""); } }} />
      </XStack>
      <XStack gap={6} flexWrap="wrap">
        {ACTS.acts.map((a) => <Action key={a.code} label={a.label} ink={ink} onPress={() => send({ kind: "act", act: a.code })} />)}
      </XStack>
      {note ? <Small color="$color10">{note}</Small> : null}
    </Card>
  );
}

export function MeetingsCard() {
  const [m] = useApi<{ meetings: Meeting[]; messages?: Message[]; heardOurs: { at: string } | null; lastListen: Listen }>("/api/meetings");
  if (!m) return null;
  return (
    <Card borderColor="$color5">
      <Eyebrow>MET NEARBY</Eyebrow>
      {m.meetings.length ? m.meetings.map((x, i) => (
        <XStack key={i} gap={10} alignItems="center">
          {x.art ? <Art path={x.art} size={48} /> : <YStack width={48} height={48} />}
          <YStack flex={1}>
            <Text fontFamily="$mono" fontSize={13} fontWeight="700" color="$color12">{x.name}</Text>
            <Small>{whenSaid(x.at)}{x.how === "lora" ? (x.hops ? ` · over LoRa, passed on by ${x.hops === 1 ? "a board" : "two boards"}` : " · over LoRa") : ""} · {x.written ? "in your INDEX" : "in your INDEX after the next SYNC"}</Small>
          </YStack>
        </XStack>
      )) : <Small>No one yet. A meeting needs another companion nearby: someone else's handheld, or the app on someone else's phone.</Small>}
      {m.messages?.length ? (
        <YStack gap={4} marginTop={6}>
          <Eyebrow>WAVES AND WORDS</Eyebrow>
          {m.messages.map((x, i) => (
            <Small key={i} color="$color11">
              {x.dir === "in" ? `${x.name}${x.ours ? " (one of yours)" : ""} ${x.kind === "wave" ? "waved" : `said “${x.text}”`}`
                              : `${x.name} ${x.kind === "wave" ? "waved at" : `said “${x.text}” to`} ${x.peer === "00000000" ? "everyone nearby" : "a daemon nearby"}`}
              {" · "}{whenSaid(x.at)}{x.hops ? " · passed on" : ""}
            </Small>
          ))}
        </YStack>
      ) : null}
      {m.lastListen || m.heardOurs ? (
        <Small color="$color8">
          {m.lastListen ? `Last listen ${whenSaid(m.lastListen.at)}: ${m.lastListen.started ? `${m.lastListen.devices} devices heard` : "the radio was busy"}.` : ""}
          {m.heardOurs ? ` Your phone and handheld last heard each other ${whenSaid(m.heardOurs.at)}.` : ""}
        </Small>
      ) : null}
    </Card>
  );
}
