// C-328: BATTLE on the YOU tab -- which daemon this phone or site fights with (one of those AWAY), everyone online to
// battle (the household's devices, and the players on the exchange), and a request on its way. The battle itself, and a
// request to this device, show over every screen (ui/battle.tsx). Every word DRAFT.
import { useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { Action, Art, Card, Eyebrow, Pending, Small, useInk } from "../../shared/ui/ui";
import { useArena } from "../../shared/ui/battle";
import { act, arenaError, untilSaid, whereSaid } from "../../platform/battle";

const BATTLE_H: [number, number] = [289, 209];   // C-344: its usual height, 375 and 720 wide
const KIND: Record<string, string> = { device: "a device here", app: "the app or site here", player: "a player on the exchange",
                                       friend: "a player in a friend's home" };   // DRAFT; friend: C-422, through THE COMMONS

export function BattleCard({ ink }: { ink?: string }) {
  const dayInk = useInk();
  ink = ink ?? dayInk;
  const a = useArena();
  const [said, setSaid] = useState("");
  // C-344: its place held until the first answer, rather than arriving under the finger a few seconds after YOU opens
  if (!a) return arenaError() ? <Card><Eyebrow>BATTLE</Eyebrow><Small>{arenaError()}</Small></Card> : <Pending title="BATTLE" height={BATTLE_H} />;
  const waiting = a.fights.find((f) => f.phase === "asked" && f.me === 0 && !f.challenge);
  // C-421: this device's own CHALLENGE waiting; the ones it could take (to it, or open to anyone); who is away to challenge
  const left = a.fights.find((f) => f.phase === "asked" && f.me === 0 && f.challenge);
  const takeable = a.fights.filter((f) => f.phase === "asked" && f.challenge && (f.open ? f.me === null : f.me === 1));
  const known = a.known ?? [];
  const challenge = async (body: { to?: string; where?: string }) => {
    setSaid("");
    try { await act("/api/battle/challenge", body); } catch (e) { setSaid((e as Error).message); }
  };
  const take = async (id: string) => {
    setSaid("");
    try { await act("/api/battle/answer", { id, accept: true, ...(a.chooses && a.daemon?.personality !== undefined ? { personality: a.daemon.personality } : {}) }); }
    catch (e) { setSaid((e as Error).message); }
  };
  const choose = async (personality: number) => { setSaid(""); try { await act("/api/battle/pick", { personality }); } catch (e) { setSaid((e as Error).message); } };
  const ask = async (to: string, label: string) => {
    setSaid("");
    try { await act("/api/battle/request", { to }); void label; } catch (e) { setSaid((e as Error).message); }
  };
  const withdraw = async (id: string) => { try { await act("/api/battle/answer", { id, accept: false }); setSaid(""); } catch (e) { setSaid((e as Error).message); } };
  const recent = a.fights.filter((f) => (f.phase === "over" && f.me !== null) || (f.challenge && f.me === 0 && (f.phase === "lapsed" || f.phase === "declined"))).slice(0, 3);
  const ended = (f: (typeof recent)[number]) =>   // DRAFT
    f.phase === "lapsed" ? "Your CHALLENGE waited a day; no one took it." : f.phase === "declined" ? `${f.sides[1].label} declined your CHALLENGE.`
      : `${f.result ?? "A draw"}${f.exp[f.me!] ? ` · +${f.exp[f.me!]} EXP` : f.counted?.[f.me!] === false ? " · no EXP (its three today were had)" : ""}`;
  return (
    <Card gap={8}>
      <Eyebrow>BATTLE</Eyebrow>
      <Small>{`One daemon each, the game's own rules. Win or lose, every daemon comes back as it went. Each daemon's first ${a.expADay ?? 3} battles a day give it EXP, which reaches the game at the next SYNC.  DRAFT`}</Small>
      {a.chooses ? (
        a.away.length ? (
          <YStack gap={4}>
            <Small color="$color10">Fight with</Small>
            <XStack flexWrap="wrap" gap={6}>
              {a.away.map((d) => (
                <XStack key={d.personality} alignItems="center" gap={6} borderWidth={2} borderRadius={6} paddingHorizontal={8} paddingVertical={4} cursor="pointer"
                        borderColor={a.daemon?.personality === d.personality ? ink : "$color6"} onPress={() => choose(d.personality!)} role="radio" aria-checked={a.daemon?.personality === d.personality}>
                  <Art path={`/art/species/${d.species}.png`} size={32} />
                  <Text fontFamily="$mono" fontSize={12} color={ink}>{`${d.nickname} ${d.level}`}</Text>
                </XStack>
              ))}
            </XStack>
          </YStack>
        ) : <Small>No daemon AWAY to fight with -- SEND one from the game first.</Small>
      ) : a.daemon ? <Small>{`This device fights with ${a.daemon.nickname}.`}</Small> : null}
      {a.daemon?.today !== undefined ? (
        <Small color="$color10">{a.daemon.today < (a.expADay ?? 3)
          ? `${a.daemon.nickname}: ${(a.expADay ?? 3) - a.daemon.today} of ${a.expADay ?? 3} battles for EXP left today.`
          : `${a.daemon.nickname} has had its ${a.expADay ?? 3} battles for EXP today; more are for the result alone.`}</Small>
      ) : null}
      {waiting ? (
        <XStack alignItems="center" justifyContent="space-between" gap={8}>
          <Small>{`Asked ${waiting.sides[1].label} -- waiting for an answer.`}</Small>
          <Action label="WITHDRAW" ink={ink} onPress={() => withdraw(waiting.id)} />
        </XStack>
      ) : a.online.length ? (
        <YStack gap={6}>
          <Small color="$color10">Online now</Small>
          {a.online.map((o) => (
            <XStack key={o.seat} alignItems="center" justifyContent="space-between" gap={8}>
              <XStack alignItems="center" gap={8} flex={1}>
                {o.daemon ? <Art path={`/art/species/${o.daemon.species}.png`} size={36} /> : <YStack width={36} />}
                <YStack flex={1}>
                  <Text fontFamily="$mono" fontSize={13} fontWeight="700" color={ink}>{o.label}</Text>
                  <Small color="$color10">{o.daemon ? `${o.daemon.nickname} · LV ${o.daemon.level}` : KIND[o.kind]}</Small>
                </YStack>
              </XStack>
              <Action label="BATTLE" ink={ink} onPress={() => ask(o.seat, o.label)} />
            </XStack>
          ))}
        </YStack>
      ) : <Small>No one else is online to battle. Leave a CHALLENGE below, or join the exchange on TRADE.</Small>}
      {takeable.length ? (
        <YStack gap={6}>
          <Small color="$color10">CHALLENGES waiting for you</Small>
          {takeable.map((f) => {
            const d = f.sides[0].daemon, gap = d && a.daemon ? Math.abs(d.level - a.daemon.level) : 0;
            return (
              <XStack key={f.id} alignItems="center" justifyContent="space-between" gap={8}>
                <XStack alignItems="center" gap={8} flex={1}>
                  {d ? <Art path={`/art/species/${d.species}.png`} size={36} /> : <YStack width={36} />}
                  <YStack flex={1}>
                    <Text fontFamily="$mono" fontSize={13} fontWeight="700" color={ink}>{`${f.sides[0].label}${whereSaid(f)}`}</Text>
                    <Small color={gap >= 10 ? "$red10" : "$color10"}>
                      {d ? `${d.nickname} LV ${d.level}${a.daemon ? ` against ${a.daemon.nickname} LV ${a.daemon.level}` : ""} · until ${untilSaid(f.until)}` : `until ${untilSaid(f.until)}`}
                    </Small>
                  </YStack>
                </XStack>
                <Action label="TAKE IT" ink={ink} onPress={() => take(f.id)} />
              </XStack>
            );
          })}
        </YStack>
      ) : null}
      {left ? (
        <XStack alignItems="center" justifyContent="space-between" gap={8}>
          <YStack flex={1}><Small>{`Your CHALLENGE ${left.open ? `to anyone${left.commons ? " in friends' homes" : left.far ? " on the exchange" : " at home"}` : `to ${left.sides[1].label}`} waits until ${untilSaid(left.until)}. ${a.daemon?.nickname ?? "Your daemon"} will fight by itself; you watch the replay.`}</Small></YStack>
          <Action label="WITHDRAW" ink={ink} onPress={() => withdraw(left.id)} />
        </XStack>
      ) : a.daemon ? (
        <YStack gap={6}>
          <Small color="$color10">Not online now -- leave a CHALLENGE. It waits a day; whoever takes it fights live, and yours fights by itself.</Small>
          {known.map((o) => (
            <XStack key={o.seat} alignItems="center" justifyContent="space-between" gap={8}>
              <XStack alignItems="center" gap={8} flex={1}>
                {o.daemon ? <Art path={`/art/species/${o.daemon.species}.png`} size={36} /> : <YStack width={36} />}
                <YStack flex={1}>
                  <Text fontFamily="$mono" fontSize={13} fontWeight="700" color={ink}>{o.label}</Text>
                  <Small color="$color10">{o.daemon ? `${o.daemon.nickname} · LV ${o.daemon.level}` : KIND[o.kind]}</Small>
                </YStack>
              </XStack>
              <Action label="CHALLENGE" ink={ink} onPress={() => challenge({ to: o.seat })} />
            </XStack>
          ))}
          <XStack flexWrap="wrap" gap={8}>
            <Action label="ANYONE AT HOME" ink={ink} onPress={() => challenge({ where: "home" })} />
            {a.player ? <Action label="ANYONE ON THE EXCHANGE" ink={ink} onPress={() => challenge({ where: "exchange" })} /> : null}
            {a.friends ? <Action label="ANYONE IN FRIENDS' HOMES" ink={ink} onPress={() => challenge({ where: "friends" })} /> : null}
          </XStack>
        </YStack>
      ) : null}
      {recent.map((f) => <Small key={f.id} color="$color10">{ended(f)}</Small>)}
      {said ? <Small>{said}</Small> : null}
      <Small color="$color8">DRAFT</Small>
    </Card>
  );
}
