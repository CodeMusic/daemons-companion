// One device's own settings, over the ones every device shares (C-159). (C-753: out of Places.tsx.)
import { useState } from "react";
import { EngineRoom } from "../../shared/ui/engineRoom";   // C-330
import { Text, XStack, YStack } from "tamagui";
import { ALONE, api } from "../../platform/net";
import { Carried, DeviceSettings } from "../../state/types";
import { Action, Choice, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { TalkFirstRow } from "./Hub";   // C-190; C-211
import { type Face, FacePicture } from "./FacePicture";
import { Row } from "./DeviceSettings";
import { WhereRow } from "./Whereabouts";

// C-160 (the user, 2026-10-18: "tap the device to open its specific settings -- sound style, volume (or mute), along with
// any other device specific settings"): one device's own settings over the shared ones (GET/POST /api/devices/<id>/settings,
// the CASINO session's) -- each row says whether it is this device's own or every device's, and goes back with one tap.
// A board's own SOUND page reports here too. Every word DRAFT.
// C-242: the watch's drains, each on or off, and the AUTO rules (server core.ts POWER)
type Power = { low: boolean; gps: boolean; lora: boolean; meet: boolean; aod: boolean; pulses: boolean; poll: number;
               gpsOnMove: boolean; radiosOnMove: boolean; stillMinutes: number };
type Own = DeviceSettings & { wakeSound?: string; face?: Face; faceSky?: boolean; hours?: 12 | 24; instrument?: "default" | "harp" | "flute"; quick?: string[];
                              power?: Power };
type OwnSettings = { device: string; shared: Own; own: Partial<Own>; settings: Own; keys: string[] };
const ROUND_FACE = /^(t-watch-s3|m5-dial|m5-cores3)-/;
const CLOCK_FACE = /^(t-watch-s3|t-watch-ultra|m5-dial|m5-cores3|t-display-pro)-/;   // C-166: the boards whose faces tell the time
const PLAYS = /^(t-watch-s3|t-watch-ultra|t-deck|m5-cardputer)/;
const QUICKS: [string, string][] = [["care", "CARE"], ["talk", "TALK"], ["music", "MUSIC"], ["hours", "HOURS"], ["casino", "CASINO"],
                                    ["routines", "ROUTINES"], ["dream", "LAST DREAM"], ["index", "INDEX"], ["books", "BOOKS"]];   // C-206, DRAFT
const GNSS = /^t-watch-ultra-/;   // C-174: the boards that know where they are   // the boards with MUSIC: the watches' strings and holes, the number keys
const FACES: [Face, string, string][] = [   // DRAFT
  ["daemon", "DAEMON", "the time above it"],
  ["clock", "CLOCK", "hands over it"],
  ["virtue", "VIRTUE", "the day's words"],
  ["together", "TOGETHER", "rings for the day"],   // C-206: drafted for the user to choose
  ["orbit", "ORBIT", "the hour going round"],
  ["suspend", "SUSPEND", "dark, for the night"],
];
// one setting's row: its name, whether it is this device's own (and back to every device's in a tap), and its choice. A
// component of its own, not one made inside the card -- made there, every redraw of PLACES was a new kind of row, and
// React built each row and its pictures again
// C-242, C-243 (the user, 2026-10-29: "a setting in the app for the watch regarding battery, like on or off for certain
// features ... make it smart so it only turns on GPS when the accelerometer detects movement"): the watch's battery, a
// switch at a time -- each sent as one part of power, kept as this watch's own. LOW POWER turns every drain to its
// thrifty side on the watch at once, and leaves these as set for when it is off again. Every word DRAFT.
function PowerRows({ id, power, own, set, ink }: { id: string; power: Power; own: object; set: (patch: Record<string, unknown>) => void; ink: string }) {
  const p = (patch: Partial<Power>) => set({ power: patch });
  const onOff: [boolean, string][] = [[true, "On"], [false, "Off"]];
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <YStack gap={4} marginTop={6}><Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10">{label}</Text>{children}</YStack>);
  return (
    <OwnRow own={own} set={set} k="power" label="BATTERY">
    <Row label="LOW POWER">
      <Choice value={power.low} options={onOff} onPick={(low) => p({ low })} ink={ink} />
      <Small color="$color10">{power.low ? "Every drain below is at its thrifty side: GPS and LoRa off, a slower check, a dimmer, shorter screen. Charging turns it off." : "Off: the watch uses the switches below. You can also say \"INDEX, low power on\"."}</Small>
    </Row>
    {GNSS.test(id) ? (
      <Row label="GPS">
        <Choice value={!power.gps ? "off" : power.gpsOnMove ? "move" : "on"} ink={ink}
                options={[["move", "When it moves"], ["on", "Always"], ["off", "Off"]]}
                onPick={(x) => p(x === "off" ? { gps: false } : { gps: true, gpsOnMove: x === "move" })} />
      </Row>
    ) : null}
    <Row label="LORA">
      <Choice value={power.lora} options={onOff} onPick={(lora) => p({ lora })} ink={ink} />
    </Row>
    <Row label="MEETING OTHERS (BLUETOOTH)">
      <Choice value={power.meet} options={onOff} onPick={(meet) => p({ meet })} ink={ink} />
    </Row>
    <Row label="RADIOS ONLY WHEN IT MOVES">
      <Choice value={power.radiosOnMove} options={onOff} onPick={(radiosOnMove) => p({ radiosOnMove })} ink={ink} />
    </Row>
    <Row label="STILL FOR THIS LONG, AND THEY SLEEP">
      <Choice value={power.stillMinutes} options={[[2, "2 min"], [5, "5 min"], [10, "10 min"], [30, "30 min"]]} onPick={(stillMinutes) => p({ stillMinutes })} ink={ink} />
    </Row>
    <Row label="CHECKS IN WITH THE COMPANION">
      <Choice value={power.poll} options={[[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"], [600, "10 min"]]} onPick={(poll) => p({ poll })} ink={ink} />
    </Row>
    {GNSS.test(id) ? (                                                        /* the AMOLED's only (the watch session) */
      <Row label="ALWAYS-ON FACE">
        <Choice value={power.aod} options={onOff} onPick={(aod) => p({ aod })} ink={ink} />
      </Row>
    ) : null}
    <Row label="PULSES (TAPS ON THE WRIST)">
      <Choice value={power.pulses} options={onOff} onPick={(pulses) => p({ pulses })} ink={ink} />
    </Row>
    </OwnRow>
  );
}
function OwnRow({ k, label, own, set, children }: { k: string | string[]; label: string; own: object;
                  set: (patch: Record<string, unknown>) => void; children: React.ReactNode }) {
  const keys = Array.isArray(k) ? k : [k], mine = keys.some((x) => x in own);
  return (
    <YStack gap={4} marginTop={8}>
      <XStack gap={8} alignItems="baseline" flexWrap="wrap">
        <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10">{label}</Text>
        {mine ? <Text fontSize={12} color="$color9" cursor="pointer" role="button"
                      onPress={() => set(Object.fromEntries(keys.map((x) => [x, null])))}>{"this one's own · back to every device's"}</Text>
              : <Text fontSize={12} color="$color10">as every device</Text>}
      </XStack>
      {children}
    </YStack>
  );
}
// C-335 (the T-Watch Ultra lane, 2026-11-16): the watch updated from its card -- what firmware the hub holds for it, and
// UPDATE, behind a second tap, sending the watch the command to install the build its card holds and restart. The watch
// copies a newer build onto its card on its own (on the charger, or awake above 40%, never in the night). Every word DRAFT.
type HeldImage = { board: string; build: string; size: number; sha256: string; at: string };
function UpdateRow({ id, firmware, ink }: { id: string; firmware: string | null; ink: string }) {
  // C-752: undefined while asked, null when the hub holds none (or could not say), as the hand-written effect had it
  const [image, , missing] = useApi<HeldImage>("/api/firmware?board=t-watch-ultra");
  const held: HeldImage | null | undefined = missing ? null : image ?? undefined;
  const [sure, setSure] = useState(false), [sent, setSent] = useState(false);
  const same = !!held && !!firmware && firmware.includes(held.build);
  return (
    <YStack gap={4} paddingVertical={6}>
      <Text fontFamily="$mono" fontSize={12} letterSpacing={2} color="$color11">FIRMWARE</Text>
      {held ? <Small>{`The hub holds build ${held.build} (${new Date(held.at).toLocaleDateString()}, ${Math.round(held.size / 1024)} KB).` +
                      (same ? " The watch already runs it." : " The watch copies it onto its card by itself, on the charger or awake.")}</Small>
        : held === null ? <Small color="$color10">{"The hub holds no firmware for the watch yet."}</Small> : null}
      {sent ? <Small color="$color10">{"Sent: the watch installs what its card holds when it next checks in, then restarts."}</Small>
        : held && !same ? (
        <XStack gap={8}>
          <Action label={sure ? "YES, UPDATE NOW" : "UPDATE"} ink={ink}
                  onPress={async () => { if (!sure) { setSure(true); return; } await api("/api/device/update", { device: id }); setSent(true); }} />
          {sure ? <Action label="NOT NOW" ink={ink} onPress={() => setSure(false)} /> : null}
        </XStack>
      ) : null}
      <Small color="$color9">DRAFT</Small>
    </YStack>
  );
}
export function OwnSettingsCard({ id, ink, daemon, firmware = null }: { id: string; ink: string; daemon?: Carried | null; firmware?: string | null }) {
  const path = `/api/devices/${encodeURIComponent(id)}/settings`;
  const [s, setS, failed] = useApi<OwnSettings>(path);   // C-752
  const [said, setSaid] = useState("");
  if (!s) return failed ? <Small color="$color8">{failed}</Small> : <Small>Asking the companion…</Small>;
  const set = async (patch: Record<string, unknown>) => {
    try { const r = await api<Pick<OwnSettings, "own" | "settings">>(path, patch); setS({ ...s, ...r }); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
  };
  const v = s.settings;
  return (
    <YStack backgroundColor="$color2" borderRadius={6} padding={12} gap={2} marginTop={6}>
      <Text fontFamily="$mono" fontSize={12} letterSpacing={2} color="$color11">ITS OWN SETTINGS</Text>
      <OwnRow own={s.own} set={set} k={["sound", "volume"]} label="SOUND">
        <Choice value={v.sound ? v.volume : 0} options={[[0, "Off"], [20, "Quiet"], [40, "Middle"], [70, "Loud"], [100, "Loudest"]]}
                onPick={(x) => set(x === 0 ? { sound: false } : { sound: true, volume: x })} ink={ink} />
      </OwnRow>
      <OwnRow own={s.own} set={set} k="wakeSound" label="THE WAKE JINGLE">
        <Choice value={v.wakeSound ?? "power"} options={[["power", "When it starts"], ["every", "Every time it wakes"]]}
                onPick={(wakeSound) => set({ wakeSound })} ink={ink} />
      </OwnRow>
      <OwnRow own={s.own} set={set} k="home" label="HOME, WHERE IT WAKES">
        <Choice<DeviceSettings["home"]> value={v.home} options={[["daemon", "The daemon"], ["today", "Today's step"]]} onPick={(home) => set({ home })} ink={ink} />
      </OwnRow>
      <OwnRow own={s.own} set={set} k="sleepAfter" label="SLEEP WHEN LEFT ALONE">
        <Choice value={v.sleepAfter} options={[[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"], [0, "Never"]]} onPick={(sleepAfter) => set({ sleepAfter })} ink={ink} />
      </OwnRow>
      <OwnRow own={s.own} set={set} k="ring" label="THE RING AT REST">
        <Choice value={v.ring} options={[[0, "Off"], [15, "Dim"], [33, "A third"], [60, "Bright"]]} onPick={(ring) => set({ ring })} ink={ink} />
      </OwnRow>
      {ROUND_FACE.test(id) ? (<>
        <OwnRow own={s.own} set={set} k="face" label="ITS FACE">
          <XStack gap={2} flexWrap="wrap">
            {FACES.map(([f, name, about]) => (
              <YStack key={f} role="button" cursor="pointer" width={68} gap={3} padding={2} borderRadius={6} alignItems="center"
                      borderWidth={2} borderColor={(v.face ?? "daemon") === f ? "$color9" : "transparent"} onPress={() => set({ face: f })}>
                <FacePicture face={f} sky={v.faceSky ?? true} daemon={daemon} ring="#833131" />
                <Text fontFamily="$mono" fontSize={12} fontWeight={(v.face ?? "daemon") === f ? "800" : "500"} color="$color12">{name}</Text>
                <Text fontSize={10} lineHeight={13} textAlign="center" color="$color10">{about}</Text>
              </YStack>
            ))}
          </XStack>
        </OwnRow>
        <OwnRow own={s.own} set={set} k="faceSky" label="SEASON AND WEATHER">
          <Choice value={v.faceSky ?? true} options={[[true, "On"], [false, "Off"]]} onPick={(faceSky) => set({ faceSky })} ink={ink} />
          <Small color="$color10">The season's sky behind the daemon and the weather in front, on the DAEMON and CLOCK faces.</Small>
        </OwnRow>
      </>) : null}
      {/* C-166 (the user, 2026-10-18: "watch should have a setting on the site for 12 or 24h mode"), once the companion keeps it */}
      {CLOCK_FACE.test(id) && s.keys?.includes("hours") ? (
        <OwnRow own={s.own} set={set} k="hours" label="CLOCK">
          <Choice value={v.hours ?? 24} options={[[12, "12 HOURS"], [24, "24 HOURS"]]} onPick={(hours) => set({ hours })} ink={ink} />
        </OwnRow>
      ) : null}
      {GNSS.test(id) && s.keys?.includes("quick") ? (                  /* C-206: the three buttons under the Ultra's face */
        <OwnRow own={s.own} set={set} k="quick" label="QUICK BUTTONS UNDER THE FACE">
          {[0, 1, 2].map((i) => {
            const q = v.quick ?? ["care", "music", "hours"];
            return (
              <Choice key={i} value={q[i]} options={QUICKS}
                      onPick={(x) => set({ quick: q.map((y, j) => (j === i ? x : y)) })} ink={ink} />
            );
          })}
        </OwnRow>
      ) : null}
      {/^t-watch-/.test(id) && s.keys?.includes("power") && v.power ? <PowerRows id={id} power={v.power} own={s.own} set={set} ink={ink} /> : null}
      {/* C-211: on the watch's own settings too */}
      {/^t-watch-/.test(id) && !ALONE ? <TalkFirstRow ink={ink} /> : null}
      {GNSS.test(id) ? <WhereRow id={id} ink={ink} /> : null}
      {GNSS.test(id) && !ALONE ? <UpdateRow id={id} firmware={firmware} ink={ink} /> : null}   {/* C-335 */}
      {/* the user, 2026-10-28: "a debug preview mode should be in settings to switch instruments for testing" */}
      {PLAYS.test(id) && s.keys?.includes("instrument") ? (
        <OwnRow own={s.own} set={set} k="instrument" label="INSTRUMENT (TESTING)">
          <Choice value={v.instrument ?? "default"} options={[["default", "THE SAVE'S"], ["harp", "HARP"], ["flute", "FLUTE"]]}
                  onPick={(instrument) => set({ instrument })} ink={ink} />
          <Small color="$color10">For testing PLAY: HARP or FLUTE plays that one, open whatever the save holds.</Small>
        </OwnRow>
      ) : null}
      {/* forgetting a device -- it leaves the list, its daemon back to none, until it next says hello -- is THE ENGINE
          ROOM's now (C-330), the hub's admin */}
      <EngineRoom page="devices" ink={ink} what="Forgetting a device is the hub's." />
      {said ? <Small color="$color8">{said}</Small> : null}
    </YStack>
  );
}
