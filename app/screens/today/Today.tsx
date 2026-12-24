// TODAY -- the home page: the day, the one thing, a glance at each place (C-156). (C-157: out of App.tsx.)
import { useCallback, useEffect, useState } from "react";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { Theme } from "tamagui";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { castLine, playerId } from "../../state/data";
import { api, ON_PHONE, SITE_HOME } from "../../platform/net";
import { hearSettings, soundLevel } from "../../sound/tuneSound";
import { Cast, Notebook, PlayerState, Profile, TABS, Today } from "../../state/types";
import { Action, Art, Card, careSound, Eyebrow, Small } from "../../shared/ui/ui";
import { Under } from "../../shared/pages/Reads";   // C-204
import { useWitching } from "../../shared/pages/Witching";   // C-237
import { EMERALD, hourLine } from "../../../server/src/psyche/witching";
import { useApi, useFresh } from "../../platform/useApi";   // C-344; C-693
import { TendingCard } from "../../lifemanagement/Tending";   // C-357 (3)
import { WeekBalanceCard } from "../../lifemanagement/Balance";   // C-432
import { useDay } from "../../shared/ui/ui";
import { ForkKey, SingingBowl, type BowlOf } from "../../shared/ui/bowl";   // C-351
import { CalendarSprite } from "../../shared/ui/calendarSprite";   // C-353
import { CalendarScreen } from "./Calendar";   // C-354
import { useMonth } from "../../state/month";   // C-352, C-355
import { MentionsCard } from "../library/Mentions";   // C-455
import { SpellCheckCard } from "../library/Shadow";   // C-488

export function TodayScreen({ today, reload, ink, goTo }: { today: Today; reload: () => void; ink: string; goTo: (t: (typeof TABS)[number]) => void }) {
  const witching = useWitching();                           // C-237: in the hour the day's line is turned under
  const done = async () => { if (today.next) { await api(`/api/steps/${today.next.step.id}/done`, {}); reload(); } };
  const day = useDay();                                     // C-349: the day's own colour, under any accent
  const month = useMonth(today);
  const [bowl, setBowl] = useState<BowlOf | null>(null);
  const [calendar, setCalendar] = useState(false);
  const dayBowl = (): BowlOf => ({                          // C-351: the day's bowl, ringing the day's note
    colours: [day.colour], lit: [today.day.chakra], notes: [today.day.note],
    title: `${today.day.day.toUpperCase()} · ${today.day.note}`,
    lines: [today.day.cue ?? today.day.virtue, `${today.day.chakra} · ${today.day.hue}`],
  });
  if (calendar) return <CalendarScreen today={today} onClose={() => setCalendar(false)} ink={ink} />;
  const card = (
      <Card>
        <XStack gap={12} alignItems="flex-start">
          <YStack flex={1} gap={2}>
            {/* C-351: the tuning fork beside the day's note -- tapped, the singing bowl */}
            <XStack alignItems="center" gap={2} flexWrap="wrap">
              <Eyebrow>{today.day.day.toUpperCase()} · {today.day.note}</Eyebrow>
              <ForkKey colour={day.colour} onPress={() => setBowl(dayBowl())} label={`ring ${today.day.note}, the day's note`} />
              <Eyebrow>· {today.season.toUpperCase()}</Eyebrow>
            </XStack>
            <Text fontSize={24} fontWeight="600" color="$color12">{today.day.theme ?? today.day.virtue}</Text>
            <Text fontSize={16} color={witching ? EMERALD.lit : "$color11"}>{witching ? hourLine() : today.day.cue ?? today.day.virtue}</Text>{/* C-237: turned under */}
            <Small>{today.day.chakra} · {today.day.hue} · {today.edition}</Small>
          </YStack>
          {/* C-353: the calendar beside the day, and under it the month's tone (C-355) */}
          <YStack alignItems="center" gap={4} maxWidth={96}>
            <CalendarSprite day={Number(today.date.slice(8, 10)) || new Date().getDate()} short={month.short} colours={month.colours}
                            dayColour={day.colour} onPress={() => setCalendar(true)} />
            <Text fontFamily="$mono" fontSize={10} letterSpacing={0.5} color="$color10" textAlign="center">{`${month.tone} · ${month.movement}`.toUpperCase()}</Text>
          </YStack>
        </XStack>
      </Card>
  );
  return (
    <YStack gap={14}>
      {/* C-349: back to the paper (reset leaves the accent), then the day's own theme */}
      {day.theme ? <Theme reset><Theme name={day.theme as any}>{card}<SingingBowl bowl={bowl} onClose={() => setBowl(null)} /></Theme></Theme>
        : <>{card}<SingingBowl bowl={bowl} onClose={() => setBowl(null)} /></>}
      <VaultNoticeCard ink={ink} />{/* C-693: the backup, only when something is wrong with it */}
      <SpellCheckCard onOpen={() => goTo("library")} />{/* C-488: the day's SPELL CHECK, beside the day's word */}
      <TendingCard />
      <WeekBalanceCard />{/* C-432: THE WEEK'S BALANCE, under the day's centre */}
      <MentionsCard />{/* C-455: the newest letter from your daemon, until it is read */}
      <Card borderLeftWidth={6} borderLeftColor="$color9" paddingVertical={20}>
        <Eyebrow>THE ONE THING</Eyebrow>
        {today.next ? (
          <>
            <Text fontSize={22} fontWeight="600" lineHeight={30} color="$color12">{today.next.step.text}</Text>
            <Small>{today.next.goal} › {today.next.subitem}</Small>
            <Action label="Done" onPress={done} ink={ink} />
          </>
        ) : (
          <Small>Nothing to do yet. Add a goal, and the first step will wait here.</Small>
        )}
      </Card>
      <TodayMore goTo={goTo} ink={ink} note={today.day.note} />
    </YStack>
  );
}

// C-693 (the user, 2026-11-30, by multiple choice: "Yes, on TODAY"): THE VAULT's notice -- while the backup is on, a
// proof that did not open everything, or a day without reaching the vault, is told here at the top, where it is seen,
// and goes by itself once a proof or an exchange succeeds. Nothing while all is well or the backup is off. Every word DRAFT.
type VaultNotice = { kind: "proof"; at: string; wrong: string[] } | { kind: "quiet"; since: string; error: string | null };
function VaultNoticeCard({ ink }: { ink: string }) {
  const [v, setV] = useApi<{ notice: VaultNotice | null }>("/api/backup/notice");
  const [proving, setProving] = useState(false);
  const n = v?.notice;
  if (!n) return null;
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const prove = async () => {
    setProving(true);
    try { await api("/api/settings/backup/prove", {}); setV(await api<{ notice: VaultNotice | null }>("/api/backup/notice")); }
    catch { /* the card stays as it was */ }
    finally { setProving(false); }
  };
  return (
    <Card borderLeftWidth={6} borderLeftColor="#d4483b">
      <Eyebrow>THE VAULT</Eyebrow>
      {n.kind === "proof"
        ? <Text fontSize={16} color="$color12">{`When the hub last proved your backup (${when(n.at)}), not everything came back from THE VAULT: ${n.wrong.join("; ")}.  DRAFT`}</Text>
        : <Text fontSize={16} color="$color12">{`Your backup has not reached THE VAULT since ${when(n.since)}${n.error ? ` (${n.error})` : ""}. The hub keeps trying every minute.  DRAFT`}</Text>}
      {SITE_HOME
        ? <XStack gap={8} alignItems="center" flexWrap="wrap">
            {n.kind === "proof" ? <Action label={proving ? "Proving..." : "Prove again"} ink={ink} onPress={prove} /> : null}
            <Small>More in SETTINGS, SYSTEM, BACKUP.  DRAFT</Small>
          </XStack>
        : <Small>More on the hub's site at home: SETTINGS, SYSTEM, BACKUP.  DRAFT</Small>}
    </Card>
  );
}

// C-156 (the user, 2026-10-18: "the home page should have more content"): TODAY as the home page -- under the day and the
// one thing, a glance at each place: the daemon and its care, NEARBY's latest, the game, what waits in the LIBRARY. Each
// card opens its place. Every word DRAFT.
export function TodayMore({ goTo, ink, note }: { goTo: (t: (typeof TABS)[number]) => void; ink: string; note: string }) {
  const [life, setLife] = useState<{ word: string; cue: string | null; fed: { today: number; due: number }; watered: { today: number; due: number } } | null>(null);
  const [party, setParty] = useState<{ slot: number; nickname: string; away: boolean }[] | null>(null);
  const [p, setP] = useState<Profile | null>(null);
  const [nb, setNb] = useState<Notebook | null>(null);
  const [last, setLast] = useState<Cast | null>(null);
  const [said, setSaid] = useState("");
  const [under, setUnder] = useState("");                 // C-204: words under words, once the book is held
  const [own, setOwn] = useState<{ slot: number; nickname: string } | null | undefined>(undefined);   // this player's own (a box's, C-103); undefined: not heard yet
  const player = useAudioPlayer(null);
  useEffect(() => {                                         // C-160: this phone's own SOUND, as the DAEMON page reads it
    playerId().then((id) => api<{ settings: { sound?: boolean; volume?: number } }>(`/api/devices/${encodeURIComponent(id)}/settings`))
      .then((r) => hearSettings(r.settings)).catch(() => {});
  }, []);
  const load = useCallback(() => {
    playerId().then((id) => api<PlayerState>(`/api/device/state?device=${id}`)).then((st) => setOwn(st.daemon ?? null)).catch(() => setOwn(null));
    api<typeof life>("/api/daemon/life").then(setLife).catch(() => {});
    api<{ party: typeof party }>("/api/party").then((r) => setParty(r.party)).catch(() => {});
    api<Profile>("/api/profile").then(setP).catch(() => {});
    api<Notebook>("/api/notebook").then(setNb).catch(() => {});
    api<{ items: Cast[] }>("/api/broadcasts").then((r) => setLast([...r.items].reverse().find((c) => !c.mine) ?? null)).catch(() => {});
  }, []);
  const fresh = useFresh();   // C-344: a fresher answer read again in place
  useEffect(load, [load, fresh]);
  // the phone's own; only once it is known to have none, the first away -- never another daemon shown first, then swapped
  const d = own === undefined ? null : own ?? party?.find((x) => x.away) ?? null;
  // as the DAEMON page and the boards tend it: the day's phrase (C-114), the boards' word, then the daemon's own line (C-196)
  const care = async (c: "feed" | "water" | "train") => {
    setSaid(c === "feed" ? "Eaten." : c === "water" ? "Drank." : "Learned."); setUnder("");
    if (ON_PHONE && soundLevel() > 0) {
      try { await setAudioModeAsync({ playsInSilentMode: false }); player.replace({ uri: careSound(c, note) }); player.volume = soundLevel(); player.play(); }
      catch { /* quiet is fine */ }
    }
    try { const r = await api<{ said?: string; under?: string }>(`/api/daemon/${c}`, {}); if (r.said) setSaid(r.said); setUnder(r.under ?? ""); load(); }
    catch (e) { setSaid((e as Error).message); }
  };
  const unread = nb?.sections.flatMap((s) => s.pages).filter((x) => x.unread).length ?? 0;
  const songs = nb?.sections.find((s) => s.name === "SONGBOOK")?.pages.length ?? 0;
  const won = p?.casino?.pending ?? 0;
  const link = (t: (typeof TABS)[number]) => ({ cursor: "pointer" as const, role: "button" as const, hoverStyle: { borderColor: "$color9" }, onPress: () => goTo(t) });
  return (
    <>
      {d && life ? (
        <Card>
          <XStack gap={12} alignItems="center" {...link("daemon")}>
            <Art path={`/art/party/${d.slot}.png`} size={64} />
            <YStack flex={1} gap={2}>
              <Eyebrow>YOUR DAEMON</Eyebrow>
              <Text fontFamily="$mono" fontSize={16} fontWeight="700" color="$color12">{`${d.nickname} · ${life.word}`}</Text>
              <Small>{life.cue ?? `fed ${life.fed.today} · watered ${life.watered.today}`}</Small>
            </YStack>
            <Text fontSize={18} color="$color10">›</Text>
          </XStack>
          <XStack gap={8} flexWrap="wrap" marginTop={6}>
            <Action label="Feed" ink={ink} onPress={() => care("feed")} />
            <Action label="Drink" ink={ink} onPress={() => care("water")} />
            <Action label="Learn" ink={ink} onPress={() => care("train")} />
          </XStack>
          {said ? <Small>{said}</Small> : null}
          <Under words={under} />
        </Card>
      ) : null}
      {last ? (
        <Card {...link("daemon")}>
          <Eyebrow>NEARBY</Eyebrow>
          <Text fontSize={15} color="$color12">{castLine(last)}</Text>
        </Card>
      ) : null}
      {p ? (
        <Card {...link("you")}>
          <Eyebrow>YOUR GAME</Eyebrow>
          <Text fontSize={15} color="$color12">{`${p.savedIn?.place ? `Saved in ${p.savedIn.place}` : "Saved"} · ${p.marks.filter(Boolean).length} MARKS · ${p.money.toLocaleString()}`}</Text>
          {won || p.casino?.spins ? <Small>{`The CASINO: ${won > 0 ? "+" : ""}${won.toLocaleString()} at the next SYNC.`}</Small> : null}
        </Card>
      ) : null}
      {unread || songs ? (
        <Card {...link("library")}>
          <Eyebrow>IN THE LIBRARY</Eyebrow>
          <Text fontSize={15} color="$color12">{[unread ? `${unread} NOTEBOOK page${unread === 1 ? "" : "s"} not yet read` : "", songs ? `${songs} song${songs === 1 ? "" : "s"} in the SONGBOOK` : ""].filter(Boolean).join(" · ")}</Text>
        </Card>
      ) : null}
    </>
  );
}
