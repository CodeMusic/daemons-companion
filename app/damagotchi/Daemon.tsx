// DAEMON -- Yours (its life, care, TALK, SYNC, NEARBY, meetings), CHAT (C-795), Party; the INDEX and the Routines are their own files. (C-157: out of App.tsx.)
import { readingVoice } from "../platform/voiceFile";
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { useVoice } from "../shared/ui/useVoice";   // C-752: TALK's voice, which the LIBRARY and THE MIND play too
import { ALONE, api, LOCAL, ON_PHONE, redrawWidgetNow, WIDGET } from "../platform/net";
import { Carried, Daemon, DeviceRow, IndexEntry, Settings } from "../state/types";
import { Action, Art, Card, Choice, Eyebrow, Segments, Small } from "../shared/ui/ui";
import { IndexScreen } from "../shared/pages/Index";
import { OwnVoiceOverlay, ShimmerArt, useOwnVoice } from "../shared/pages/OwnVoice";   // C-303
import { RoutinesCard } from "./Routines";
import { SoundingsScreen } from "./Soundings";
import { DreamsScreen } from "./Dreams";   // C-200
import { MindScreen } from "./Mind";       // C-254
import { CreationsScreen } from "./Creations";   // C-358
import { MeetingsScreen } from "./Meetings";   // C-212
import { ReadsCard } from "../shared/pages/Reads";   // C-203, C-204
import { useFresh } from "../platform/useApi";
import { heardSync } from "../shared/ui/received";              // C-261
import type { Arrival } from "../../server/src/core";
import { LifeCard } from "./LifeCard";
import { Talking } from "./useTalk";
import { MeetingsCard, NearbyCard } from "./Nearby";
import { ChatList } from "./chat/ChatList";   // C-795
import { MessagesScreen } from "./Messages";   // C-803

export function DaemonScreen({ ink, goSettings }: { ink: string; goSettings: () => void }) {
  const [seg, setSeg] = useState<"yours" | "chat" | "messages" | "party" | "index" | "routines" | "soundings" | "dreams" | "mind" | "meetings" | "creations">("yours");   // C-156; C-200 dreams; C-254 mind
  const [party, setParty] = useState<Daemon[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ species: number; name: string; category: string; entry: string; said?: string;
                                     mouth?: IndexEntry["mouth"] } | null>(null);
  const speak = useVoice();
  const telling = useOwnVoice();                           // C-303: the daemon's own telling, by a tap on its sprite
  const [reading, setReading] = useState(false);
  const readAloud = async (species: number) => {           // C-65: the INDEX entry, in the INDEX voice
    setReading(true);
    try { speak(await readingVoice({ species })); } catch { /* the card says nothing new */ }   // kept on the phone after the first time
    finally { setReading(false); }
  };
  const [note, setNote] = useState("");
  const [needPath, setNeedPath] = useState(false);   // C-30: SYNC with no save path set -> a modal that teaches it
  const [canPick, setCanPick] = useState(false);
  // C-116: the daemon this phone tends -- a party daemon AWAY if there is one, else the one its widget hosts, else the
  // first AWAY anywhere (C-103: most wait in a box, and the card was hidden for all of them)
  const [hosted, setHosted] = useState<Daemon | null>(null);
  const [own, setOwn] = useState(false);                 // the phone's own, as TODAY shows it, over any other away
  // C-416 (the user, 2026-11-18, by multiple choice): the widget follows the app. The app and its widget are one device
  // to the companion (the widget's id, asThisDevice), so the daemon shown here is the one that device carries; a phone
  // that carries none yet takes the first away that no other device has, here, so the widget draws the same one.
  const [choices, setChoices] = useState<{ me: string; away: Carried[]; now: number | null } | null>(null);
  const load = useCallback(() => {
    api<{ party: Daemon[] }>("/api/party").then((r) => { setParty(r.party); setError(""); }).catch((e) => setError(e.message));
    api<{ devices: DeviceRow[]; away: Carried[] }>("/api/devices").then(async (v) => {
      const mine = WIDGET ? await WIDGET.widgetId() : null;
      let own = v.devices.find((x) => x.id === mine)?.daemon ?? null;
      if (mine && !own && !ALONE) {
        const taken = new Set(v.devices.filter((x) => x.id !== mine && x.daemon).map((x) => x.daemon!.personality));
        const free = v.away.find((a) => !taken.has(a.personality));
        if (free) {
          const w = await api<{ devices: DeviceRow[]; away: Carried[] }>("/api/devices/carry", { id: mine, personality: free.personality }).catch(() => null);
          own = w?.devices.find((x) => x.id === mine)?.daemon ?? null;
          if (own) redrawWidgetNow();
        }
      }
      const d = own ?? v.away[0] ?? null;
      setHosted(d ? { ...d, friendship: 0, away: true, asked: false, holding: null } : null);
      setOwn(!!own);
      setChoices(mine && !ALONE ? { me: mine, away: v.away, now: own?.personality ?? null } : null);
    }).catch(() => {});
  }, []);
  const carryHere = async (personality: number | null) => {   // C-416: this phone's daemon, and so its widget's
    if (!choices) return;
    await api("/api/devices/carry", { id: choices.me, personality }).catch(() => {});
    redrawWidgetNow(); load();
  };
  const fresh = useFresh();   // C-344: a fresher answer read again in place
  useEffect(load, [load, fresh]);
  // C-21: the one SYNC. It reads the save, receives or returns a daemon if the game asked, links the save (so the
  // game shows SEND), and settles a daemon brought home without the app. Close the game first.
  const doSync = async () => {
    const r = await api<{ sameGame: boolean; firstSave: boolean; married: { name: string }; received: string[];
                          returned: string[]; refused: string[]; firstLink: boolean; recalledSeen: boolean;
                          grew: { nickname: string; exp: number; from: number; to: number } | null;
                          backup: string | null; casino: { won: number; spins: number; from: number; to: number } | null;
                          wire?: { delivered: number; heard: number; calling: boolean };
                          player?: string; arrivals?: Arrival[] }>("/api/sync", {});
    heardSync(r);                                               // C-261: RECEIVED, for what it brought
    const said: string[] = [];
    if (!r.sameGame) said.push(`This save belongs to a different game. Your companion hosts daemons from ${r.married.name}'s.`);
    if (r.firstLink) said.push("Linked. Your game now offers SEND in a daemon's menu.");
    r.received.forEach((n) => said.push(`${n} is with your device now.`));
    r.returned.forEach((n) => said.push(`${n} is home.`));
    r.refused.forEach((n) => said.push(n));                     // T-397: the server says why, whole
    if (r.recalledSeen) said.push("The daemon you brought home in the game is settled here too.");
    // C-569: THE TELEPHONE in the player's house (DRAFT)
    if (r.wire?.calling) said.push("Your call from the telephone came through.");
    if (r.wire?.delivered) said.push(`${r.wire.delivered} message${r.wire.delivered === 1 ? " is" : "s are"} waiting on the telephone in BLANCHE.`);
    if (r.casino) {                                             // C-149: the CASINO's coins, written into the save's money (DRAFT)
      const c = r.casino, spins = `${c.spins} spin${c.spins === 1 ? "" : "s"}`;
      said.push(c.to === c.from && c.won > 0 ? `The CASINO won ${c.won.toLocaleString()} over ${spins}, but your MONEY is already full.`
        : c.won >= 0 ? `The CASINO won ${c.won.toLocaleString()} over ${spins}: MONEY ${c.from.toLocaleString()} to ${c.to.toLocaleString()}.`
        : `The CASINO lost ${(-c.won).toLocaleString()} over ${spins}: MONEY ${c.from.toLocaleString()} to ${c.to.toLocaleString()}.`);
    }
    if (r.grew) said.push(r.grew.to > r.grew.from ? `${r.grew.nickname} came home grown: level ${r.grew.from} to ${r.grew.to}.`
                                                  : `${r.grew.nickname} came home with ${r.grew.exp} more experience.`);   // C-45
    // C-111: on a phone alone the game's save changed here -- it goes back to Delta, or the game never sees it
    if (ALONE && r.backup) said.push("Now give the save back to Delta: Save to Files, then in Delta, hold the game and Import Save File.");
    setNote(said.length ? said.join(" ") : "Synced. Nothing was waiting.");
    load();
    if (ALONE) redrawWidgetNow();
    if (ALONE && r.backup) await LOCAL!.shareSave().catch(() => {});
  };
  // C-30: before syncing, make sure a save is set. If not, teach it rather than fail.
  // Reviewed 2026-10-04: a SYNC that fails (a file that is not a DAEMONS save, a save the game is still writing) used
  // to fail silently; now it says why. And the check is that the file IS a save, not merely that it exists.
  const syncNow = async () => {
    try {
      const s = await api<Settings>("/api/settings");
      setCanPick(s.canPick);
      if (!s.valid) { setNeedPath(true); return; }
      await doSync();
    } catch (e) { setNote(`SYNC did not finish: ${(e as Error).message}`); }
  };
  const pickAndSync = async () => {
    try {
      const r = await api<Settings & { picked: string | null }>("/api/settings/pick", {});
      if (r.picked && r.valid) { setNeedPath(false); await doSync(); }
      else if (r.picked) setNote("That file is not a DAEMONS save. Choose the .sav the game writes.");
    } catch (e) { setNote(`Could not set the save: ${(e as Error).message}`); }
  };
  // The SYNC card is always shown -- when no save is set yet, SYNC is how the user is taught to set one (C-30).
  const asked = party?.some((d) => d.asked) ?? false;
  const away = (own ? hosted : null) ?? party?.find((d) => d.away) ?? hosted ?? undefined;
  return (
    <YStack gap={14}>
      <Segments value={seg} onChange={setSeg} options={[["yours", "Yours"], ["chat", "CHAT"], ["messages", "MESSAGES"], ["party", "Party"], ["index", "INDEX"], ["routines", "Routines"], ["soundings", "SOUNDINGS"], ["dreams", "DREAMS"], ["meetings", "MEETINGS"]]} />
      {seg === "chat" ? <ChatList ink={ink} /> : null}{/* C-795 */}
      {seg === "messages" ? <MessagesScreen ink={ink} /> : null}{/* C-803: what it said in its bubbles */}
      {seg === "index" ? <IndexScreen ink={ink} /> : null}
      {seg === "soundings" ? <SoundingsScreen /> : null}
      {seg === "dreams" ? <DreamsScreen ink={ink} /> : null}
      {seg === "mind" ? <MindScreen /> : null}
      {seg === "meetings" ? <MeetingsScreen ink={ink} /> : null}
      {seg === "creations" ? <CreationsScreen ink={ink} onClose={() => setSeg("yours")} /> : null}{/* C-358 */}
      {seg === "routines" ? <RoutinesCard ink={ink} daemon={away && !ALONE ? { nickname: away.nickname, slot: away.slot ?? null } : null} /> : null}{/* IT SINGS, THE EASEL, SLEEP SOUNDS: its routines */}
      {seg === "yours" ? (<>
      {!away ? null : ON_PHONE && !ALONE
        ? <Talking name={away.nickname}>{(talk) => <LifeCard ink={ink} name={away.nickname} daemon={away} talk={talk} />}</Talking>
        : <LifeCard ink={ink} name={away.nickname} daemon={away} />}
      {choices && choices.away.length > 1 ? (
        <YStack gap={4}>
          <Small>On this phone and its widget. DRAFT</Small>
          <Choice<number | null> value={choices.now} ink={ink} onPick={carryHere}
            options={[...choices.away.map((a): [number | null, string] => [a.personality, a.nickname || a.name]), [null, "None"]]} />
        </YStack>
      ) : null}{/* C-416 */}
      {away ? <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color={ink} cursor="pointer" role="link"
                    onPress={() => setSeg("mind")}>{"THE MIND ›"}</Text> : null}{/* C-254: a look around its mind, DRAFT */}
      <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="700" color={ink} cursor="pointer" role="link"
            onPress={() => setSeg("creations")}>{"ITS GALLERIES ›"}</Text>{/* C-358: what the daemons made -- songs, paintings, sleep sounds; making them is in ROUTINES. DRAFT */}
      {needPath ? (
        <Card borderColor="$color9" borderLeftWidth={6} borderLeftColor="$color9">
          <Eyebrow>FIRST, YOUR SAVE</Eyebrow>
          <Small>To sync, the app needs your DAEMONS save (a .sav file). From an emulator, it is the .sav beside the ROM; from a cartridge, pull the save to your computer first.</Small>
          <XStack gap={8} flexWrap="wrap" marginTop={4}>
            {canPick ? <Action label="Choose a save…" onPress={pickAndSync} ink={ink} /> : null}
            <Action label="Settings" onPress={() => { setNeedPath(false); goSettings(); }} ink={ink} />
          </XStack>
        </Card>
      ) : null}
      <Card borderColor={asked ? "$color9" : "$color5"}>
        <Small>{asked ? "The game is asking. Close it first, then SYNC." : "Close the game, then SYNC to bring your save across."}</Small>
        <Action label="SYNC" onPress={syncNow} ink={ink} />
      </Card>
      {note ? <Small>{note}</Small> : null}
      {error && !needPath ? <Small color="$color8">{error}</Small> : null}
      <NearbyCard ink={ink} />
      <MeetingsCard />
      <ReadsCard />
      </>) : null}
      {seg === "party" ? (<>
      <XStack flexWrap="wrap" gap={12}>
        {(party ?? []).map((d) => (
          <YStack key={d.slot} width={150} alignItems="center" backgroundColor="$color1" borderWidth={1}
                  borderColor="$color5" borderRadius={4} padding={10} gap={2} opacity={d.away ? 0.45 : 1}
                  cursor="pointer" hoverStyle={{ borderColor: "$color9" }} role="button"
                  onPress={() => api<any>(`/api/species/${d.species}`).then((x) => setOpen({ species: d.species, name: x.name, category: x.category, entry: x.entry, said: x.said, mouth: x.mouth }))}>
            <Art path={`/art/party/${d.slot}.png`} size={128} />
            <Text fontFamily="$mono" fontSize={13} fontWeight="700" color="$color12">{d.nickname}</Text>
            <Small>{d.name} · L{d.level}</Small>
            {d.away ? <Small color="$color10">ON YOUR DEVICE</Small> : null}
            {d.holding ? <Small>holding {d.holding}</Small> : null}
            {d.spirits?.words ? <Small color="$color10">{d.spirits.words}</Small> : null}{/* DAEMONS T-519: as the game's summary says it */}
            {d.asked ? <Small color="$color10">{d.away ? "ASKED HOME" : "ASKED TO GO"}</Small> : null}
          </YStack>
        ))}
      </XStack>
      {open ? (
        <Card borderColor="$color9" position="relative" overflow="hidden">
          {/* C-303 (DAEMONS T-522; the user, 2026-11-06): the card shows the record and reads it in the INDEX voice; the
              daemon's own telling is the sprite's -- it shimmers, and a tap lays the daemon over the card to say it. */}
          <XStack gap={12} alignItems="center">
            <ShimmerArt path={`/art/species/${open.species}.png`} size={64} on={!!open.said && !telling.told && !reading}
                        onPress={() => telling.speak(open.species, open.said!)} />
            <YStack flex={1}><Eyebrow>{open.name} · {open.category} DAEMON</Eyebrow></YStack>
          </XStack>
          <Text fontSize={16} lineHeight={24} color="$color12">{open.entry}</Text>
          {ON_PHONE ? <Action label={reading ? "Reading…" : "Read aloud"} onPress={() => { if (!telling.told) readAloud(open.species); }} ink={ink} /> : null}
          {telling.failed ? <Small color="$color8">{telling.failed}</Small> : null}
          {telling.told?.species === open.species ? (
            <OwnVoiceOverlay species={open.species} art={`/art/species/${open.species}.png`} name={open.name} mouth={open.mouth} phase={telling.told.phase}
                             onStop={telling.stop} onGone={telling.gone} />
          ) : null}
        </Card>
      ) : null}
      </>) : null}
    </YStack>
  );
}
