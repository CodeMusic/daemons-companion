// SETTINGS -- the save, the app, the look, the voice; on the phone THIS PHONE; on the site PAIR A PHONE and AWAY FROM HOME. (C-157: out of App.tsx.)
// C-350 (the user, 2026-11-12, by multiple choice): in four inner tabs -- GENERAL (the save, the weather, the game put
// away), THEME (light or dark, the palette, the accents from the game, the hemisphere), VOICES (who answers, THE MIND)
// and SYSTEM (this app, hosting, pairing, away from home, developer mode).
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { Input, Text, XStack, YStack } from "tamagui";
import { BUILD } from "../../state/data";
import { ALONE, api, LOCAL, ON_PHONE, pairAgain, redrawWidgetNow, SERVER, SITE_HOME } from "../../platform/net";
import { EngineRoom } from "../../shared/ui/engineRoom";   // C-330: MAKE THE VOICES AGAIN moved there
import { Settings } from "../../state/types";
import { useWidgetConfig } from "../../state/widgetConfig";   // C-739
import { Action, Card, Choice, Entry, Eyebrow, Pending, Segments, Small, useHeld } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { SavesCard, useSaves } from "./Saves";   // C-215
import { muteAway, setMuteAway } from "../../state/away";
import { DevModeCard } from "../../shared/ui/devpanel";
import { MindCard } from "./Mind";   // C-307 (was C-280's PhoneMind)
import { MindAtWork } from "./MindMap";   // C-319
import { PerspectiveCard } from "./Perspective";   // C-588
import { HoardSettingsCard } from "./Hoard";   // C-601
import { HomeAssistantCard } from "../places/Home";
import { ThemeSettings } from "./Theme";   // C-349, C-350
import { usePlace } from "../../state/place";

// C-344: each card's usual height on a page 375 and 720 wide, held while its first answer is awaited (measured on the
// site, 2026-11-11)
const WEATHER_H: [number, number] = [231, 191], TALK_H: [number, number] = [1180, 773];
const PAIR_H: [number, number] = [181, 161], RELAY_H: [number, number] = [306, 266];
// C-29: the save path, set here and kept by the server. The user picks a file once (emulator or cart) and SYNC just
// works; "open the folder" shows where to put a save.
type SettingsTab = "general" | "theme" | "voices" | "system";
const SETTINGS_TABS: [SettingsTab, string][] = [["general", "GENERAL"], ["theme", "THEME"], ["voices", "VOICES"], ["system", "SYSTEM"]];   // DRAFT
export function SettingsScreen({ ink }: { ink: string }) {
  const [tab, pick] = usePlace<SettingsTab>("settings.tab", "general");   // C-309: kept while the app runs
  return (
    <YStack gap={14}>
      <Segments value={tab} onChange={pick} options={SETTINGS_TABS} />
      {tab === "general" ? (
        <YStack gap={14}>
          {ALONE ? <AloneSettings ink={ink} /> : <SavePathSettings ink={ink} />}
          <WeatherCard ink={ink} />
          {ALONE ? null : <CaresCard ink={ink} />}{/* C-415 */}
          {ON_PHONE ? <GameAwayCard ink={ink} /> : null}
        </YStack>
      ) : tab === "theme" ? <ThemeSettings ink={ink} />
      : tab === "voices" ? (
        <YStack gap={14}>
          {ALONE ? null : <TalkSettingsCard ink={ink} />}
          <MindCard ink={ink} />{/* C-307 */}
          <MindAtWork ink={ink} />{/* C-319 */}
          {ALONE ? null : <PerspectiveCard ink={ink} />}{/* C-588: the hub thinks, so the hub keeps it */}
          {ALONE ? null : <HoardSettingsCard ink={ink} />}{/* C-601: THE HOARD, the storage twin of THE MIND */}
        </YStack>
      ) : (
        <YStack gap={14}>
          <VersionCard ink={ink} />
          {ALONE ? <CompanionOnAComputerCard ink={ink} /> : null}
          {/* C-287: the site at home's own cards -- PAIR A PHONE, the relay, HOME ASSISTANT (they were added in App.tsx) */}
          {SITE_HOME ? <><PairCard ink={ink} /><RelayCard ink={ink} /><BackupCard ink={ink} /><HomeAssistantCard ink={ink} /></> : null}
          <DevModeCard ink={ink} />{/* C-268: on the site too, for its LOGS and </> */}
          <LeaveCompanionCard ink={ink} />
        </YStack>
      )}
    </YStack>
  );
}

// C-350: SYSTEM -- a phone hosting on its own can pair with a companion on a computer instead
function CompanionOnAComputerCard({ ink }: { ink: string }) {
  return (
    <Card>
      <Eyebrow>A COMPANION ON A COMPUTER</Eyebrow>
      <Small>For a handheld, talking with your daemon, or reaching it from another device, the companion runs on a computer.</Small>
      <Action label="Pair with a companion instead" onPress={() => { pairAgain(); }} ink={ink} />
    </Card>
  );
}

// C-111 (DRAFT): a phone hosting on its own keeps a copy of the save Delta shared; it takes a newer one, and gives it back
export function AloneSettings({ ink }: { ink: string }) {
  const [note, setNote] = useState("");
  const take = async () => {
    try { const n = await LOCAL!.importSave(); if (n) { setNote(`Taken: ${n}. SYNC on the DAEMON tab to bring its news across.`); redrawWidgetNow(); } }
    catch (e) { setNote((e as Error).message); }
  };
  const give = async () => { try { await LOCAL!.shareSave(); } catch (e) { setNote((e as Error).message); } };
  return (
    <YStack gap={14}>
      <Card borderLeftWidth={6} borderLeftColor={LOCAL?.hasSave() ? "$color9" : "$color5"}>
        <Eyebrow>THIS PHONE HOSTS ON ITS OWN</Eyebrow>
        <Small>{`Your ${LOCAL?.edition() ?? "DAEMONS"} save is kept on this phone, a copy of Delta's. After you play, bring the newer ` +
          "one here. After a SYNC, give it back: Save to Files, then in Delta, hold the game and Import Save File."}</Small>
        <XStack gap={8} flexWrap="wrap" marginTop={4}>
          <Action label="Take a newer save from Files" onPress={take} ink={ink} />
          <Action label="Give the save back to Delta" onPress={give} ink={ink} />
        </XStack>
        {note ? <Small>{note}</Small> : null}
      </Card>
    </YStack>
  );
}

// C-111: a phone paired with a companion can leave it -- to host the daemon on this phone alone (Delta's save through
// Files), or to pair with another. The first tap only asks; nothing on the companion is changed or lost. DRAFT words.
export function LeaveCompanionCard({ ink }: { ink: string }) {
  const [sure, setSure] = useState(false);
  if (!ON_PHONE) return null;
  return (
    <Card>
      <Eyebrow>THIS PHONE</Eyebrow>
      {!ALONE ? <Names ink={ink} /> : null}
      <Small>{`Paired with ${SERVER}. Leave it to host your daemon on this phone alone, or to pair with another companion. ` +
        "Everything stays on the companion; pairing back needs a new code from its site (SETTINGS, PAIR A PHONE)."}</Small>
      <XStack marginTop={4}>
        <Action label={sure ? "Tap again to leave this companion" : "Leave this companion"} ink={ink}
                onPress={() => { if (sure) pairAgain(); else { setSure(true); setTimeout(() => setSure(false), 5000); } }} />
      </XStack>
    </Card>
  );
}

// C-337 (the user, 2026-11-11): the QR pairs at once, past the name box -- so this phone's name on the companion, and
// the name your daemon calls you (the self's trainer, C-252), are set here after. Every word DRAFT.
function Names({ ink }: { ink: string }) {
  const [phone, setPhone] = useState(""), [you, setYou] = useState(""), [note, setNote] = useState("");
  useEffect(() => {
    api<{ name: string }>("/api/phone/name").then((r) => setPhone(r.name)).catch(() => {});
    api<{ trainer?: string }>("/api/self?length=short").then((r) => setYou(r.trainer ?? "")).catch(() => {});
  }, []);
  const save = async () => {
    try {
      if (phone.trim()) await api("/api/phone/name", { name: phone.trim() });
      await api("/api/self", { trainer: you.trim() });
      setNote("Kept.");
    } catch (e) { setNote((e as Error).message); }
  };
  return (
    <YStack gap={6} marginBottom={6}>
      <Small>{"This phone's name on the companion"}</Small>
      <Entry value={phone} onChange={setPhone} onSubmit={save} placeholder="this phone's name" limit={40} />
      <Small>{"What your daemon calls you"}</Small>
      <Entry value={you} onChange={setYou} onSubmit={save} placeholder="your name, or leave it empty" limit={40} />
      <XStack marginTop={2} gap={10} alignItems="center">
        <Action label="Keep these names" ink={ink} onPress={save} />
        {note ? <Small>{note}</Small> : null}
      </XStack>
    </YStack>
  );
}

export function SavePathSettings({ ink }: { ink: string }) {
  // C-344: through useApi, so SETTINGS opened again draws this card at once from its last answer
  const [s, setS, failed] = useApi<Settings>("/api/settings");
  const [typed, setTyped] = useState<string | null>(null);   // null: the path as the companion has it
  const shownPath = typed ?? s?.savePath ?? "";
  const [note, setNote] = useState("");
  const saves = useSaves();
  const load = useCallback(() => { api<Settings>("/api/settings").then((r) => { setS(r); setTyped(null); }).catch((e) => setNote(e.message)); }, [setS]);
  const said = (r: Settings) => !r.exists ? "No file at that path yet." : r.valid ? "Save set." : "That file is not a DAEMONS save.";
  const pick = async () => { const r = await api<Settings>("/api/settings/pick", {}); setS(r); setTyped(null); setNote(said(r)); };
  const save = async () => { const r = await api<Settings>("/api/settings", { savePath: shownPath }); setS(r); setTyped(null); setNote(said(r)); };
  const reveal = async () => { await api("/api/settings/reveal", {}); };
  // C-92: away, the companion's own settings may not be kept yet -- say so and show the rest, not an error. C-344: the
  // same cards in the same places before the first answer and after it, so nothing below moves when it comes
  return (
    <YStack gap={14}>
      {!s || (!saves[0] && !saves[2]) ? (
        <Card minHeight={174} borderLeftWidth={6} borderLeftColor="$color5">
          <Eyebrow>YOUR DAEMONS SAVE</Eyebrow>
          <Small color="$color8">{failed ? "Shown when the companion answers." : "…"}</Small>
        </Card>
      ) : (
      <Card borderLeftWidth={6} borderLeftColor={s.valid ? "$color9" : "$color5"}>
        <Eyebrow>YOUR DAEMONS SAVE</Eyebrow>
        <Text fontFamily="$mono" fontSize={13} color="$color12" wordWrap="break-word">{s.savePath ?? "not set"}</Text>
        <Small color={s.valid ? "$color10" : "$color8"}>
          {!s.savePath ? "Not set yet." : !s.exists ? "No file at that path yet."
            : !s.valid ? "That file is not a DAEMONS save."
            : `A DAEMONS save${s.source === "config.json" ? " (set in config.json)" : ""}.`}
        </Small>
        <XStack gap={8} flexWrap="wrap" marginTop={4}>
          {s.canPick ? <Action label="Choose a save…" onPress={pick} ink={ink} /> : null}
          {s.dir && s.canPick ? <Action label="Open the folder" onPress={reveal} ink={ink} /> : null}{/* C-170: this machine's Finder */}
        </XStack>
      </Card>
      )}
      <SavesCard saves={saves} onChosen={load} />
      <Card>
        <Eyebrow>OR TYPE THE PATH</Eyebrow>
        <Small>From an emulator, the .sav beside the ROM. From a cartridge, pull the save to your computer first. Point the emulator and the app at the same file and it just works.</Small>
        <XStack gap={8} alignItems="center" flexWrap="wrap" marginTop={4}>
          <Input flexGrow={1} minWidth={220} value={shownPath} onChangeText={setTyped} onSubmitEditing={save}
                 placeholder="/path/to/your.sav" backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={13} fontFamily="$mono" />
          <Action label="Save" onPress={save} ink={ink} />
        </XStack>
        {note && s ? <Small>{note}</Small> : null}
      </Card>
    </YStack>
  );
}

// C-158 (the user, 2026-10-18: real weather, "a city set on the site"): the city whose weather the devices and the
// CASINO's luck follow (GET/POST /api/weather; Open-Meteo, no account). "" forgets it. Every word DRAFT.
type Weather = { place: { name: string; country: string } | null; now: { kind: string; tempC: number; city: string } | null };
export function WeatherCard({ ink }: { ink: string }) {
  const [w, setW] = useState<Weather | null>(null);
  const [typed, setTyped] = useState(""), [said, setSaid] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => { api<Weather>("/api/weather").then((x) => { setW(x); setTyped(x.place?.name ?? ""); }).catch(() => setFailed(true)); }, []);
  if (!w) return failed ? null : <Pending title="THE WEATHER" height={WEATHER_H} />;   // C-344
  const save = async (city: string) => {
    setSaid("Asking…");
    try { const x = await api<Weather>("/api/weather", { city }); setW(x); setTyped(x.place?.name ?? ""); setSaid(x.place ? "" : "Forgotten: no weather now."); }
    catch (e) { setSaid((e as Error).message); }
  };
  return (
    <Card>
      <Eyebrow>THE WEATHER</Eyebrow>
      <Small>Your devices follow the real weather of one city, and so does the CASINO's luck: a clear sky or snow a little
        kinder, rain or a storm a little less.</Small>
      {w.place ? <Text fontFamily="$mono" fontSize={14} color="$color12">
        {`${w.place.name}, ${w.place.country}${w.now ? ` · ${w.now.kind}, ${Math.round(w.now.tempC)}°C` : ""}`}</Text> : <Small color="$color10">No city set.</Small>}
      <XStack gap={8} alignItems="center" flexWrap="wrap" marginTop={4}>
        <Input flexGrow={1} minWidth={180} value={typed} onChangeText={setTyped} onSubmitEditing={() => save(typed)}
               placeholder="A city" backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
        <Action label="Set" onPress={() => save(typed)} ink={ink} />
        {w.place ? <Action label="Forget" onPress={() => save("")} ink={ink} /> : null}
      </XStack>
      {said ? <Small>{said}</Small> : null}
    </Card>
  );
}
// SETTINGS' PREVIEW (preview.ts): PLAY and THE SUBTLE LAYER as if the game had given them -- a bench check, read only
export function VersionCard({ ink }: { ink: string }) {
  const commit = BUILD.split(" ")[0];
  const [v] = useApi<{ server: string | null; appChanged: boolean | null }>(`/api/version${commit ? `?build=${commit}` : ""}`);
  const [wc, setWc] = useWidgetConfig();   // C-739
  const held = useHeld([150, 122]);   // C-350: the look moved to THEME; C-344: on the site, its height once the companion's version has come
  return (
    <Card minHeight={ON_PHONE ? undefined : held}>
      <Eyebrow>THIS APP</Eyebrow>
      <Text fontFamily="$mono" fontSize={13} color="$color12">
        {ON_PHONE ? (BUILD ? `build ${BUILD}` : "a development build") : `the site, with the companion at ${v?.server ?? "..."}`}
      </Text>
      {ON_PHONE && v?.appChanged ? <Small color="$color11">A newer app is ready. On the computer: ./bindCompanion.sh phone</Small>   // DRAFT
        : ON_PHONE && v?.appChanged === false ? <Small>Up to date.</Small> : null}
      {/* C-739: SOUND EFFECTS, the same switch as WIDGET SETTINGS' (the gear on DAEMON) -- the jingles only. DRAFT */}
      <YStack height={8} /><Eyebrow>SOUND EFFECTS</Eyebrow>
      <Choice value={wc.sfx} options={[[true, "On"], [false, "Off"]]} onPick={(on) => setWc({ sfx: on })} />
      <Small color="$color10">The jingles for sites and buttons. The care's own phrases, the music and the voice always play.</Small>
    </Card>
  );
}

// C-66: who answers when you talk to your daemon -- a privacy choice, so it is said plainly. C-180: or the modules in the
// house (the hub's Module LLM, an AX630 board), and, beside it, the one voice that reads the INDEX aloud.
type Provider = "module" | "auto" | "local" | "openrouter" | "tiiny";
type Tiiny = { url: string; keySet: boolean; model: string; quick?: string; tts: string; asr: string; voice: string; stream?: string };   // C-249, C-317
type HouseModule = { url: string; name: string; busy: boolean; llm: string | null; tts: string | null; stt: string | null; error: string | null };
export function TalkSettingsCard({ ink }: { ink: string }) {
  const [t, setT, failed] = useApi<{ provider: Provider; connected: boolean; indexVoice?: "n8n" | "module"; modules?: HouseModule[];
                            moduleAddresses?: string; tiiny?: Tiiny; voices?: string;
                            health?: { tiiny?: { ok: boolean; models: string[] } | null } }>("/api/talk/settings");
  const [tiinyTyped, setTiinyTyped] = useState<{ url?: string; key?: string; model?: string; quick?: string; asr?: string; tts?: string; stream?: string } | null>(null);
  const [tiinyNote, setTiinyNote] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [looking, setLooking] = useState("");
  if (!t) return failed ? null : <Pending title="WHO ANSWERS WHEN YOU TALK" height={TALK_H} />;   // C-344
  const look = async () => {
    setLooking("Looking...");   // DRAFT
    try { setT(await api<typeof t>("/api/talk/settings", { moduleAddresses: typed ?? t.moduleAddresses ?? "" })); setTyped(null); setLooking(""); }
    catch (e) { setLooking((e as Error).message); }
  };
  const pick = async (provider: Provider) => setT(await api<typeof t>("/api/talk/settings", { provider }));
  const voice = async (indexVoice: "n8n" | "module") => setT(await api<typeof t>("/api/talk/settings", { indexVoice }));
  const modules = t.modules ?? [], house = modules.length > 0 || t.provider === "module";
  const tiinyOn = !!t.tiiny?.url, tiinyHealth = t.health?.tiiny;
  const saveTiiny = async () => {                                     // C-249: its address, key and model, then a look
    setTiinyNote("Looking...");   // DRAFT
    try { setT(await api<typeof t>("/api/talk/settings", { tiiny: tiinyTyped ?? {} })); setTiinyTyped(null); setTiinyNote(""); }
    catch (e) { setTiinyNote((e as Error).message); }
  };
  return (
    <Card>
      <Eyebrow>WHO ANSWERS WHEN YOU TALK</Eyebrow>
      <Choice value={t.provider} onPick={pick} ink={ink}
              options={[...(tiinyOn ? [["tiiny", "The Tiiny"] as [Provider, string]] : []),
                        ...(house ? [["module", "In the house"] as [Provider, string]] : []),
                        ["auto", "Mine, then OpenRouter"], ["local", "Only mine"], ["openrouter", "OpenRouter"]]} />
      <Small>{t.provider === "tiiny" ? "Your daemon thinks on the Tiiny in your house, with everything it knows about itself. "
          + "If the Tiiny is away, the talk goes to the house boards, then your own model."   /* DRAFT */
        : t.provider === "module" ? "The daemons think, speak and listen on the AI boards in your house; nothing you say leaves it. "
          + "When every board is busy, the talk goes to your own model so nobody waits."   /* DRAFT */
        : t.provider === "local" ? "Your words stay on your own machines. If your model is busy or off, the daemon says it cannot answer."
        : t.provider === "openrouter" ? "The words heard go to OpenRouter to be answered. The recording itself never leaves home."
        : "Your own model answers; when it is busy, the words heard go to OpenRouter so nobody waits. The recording never leaves home."}</Small>
      {modules.map((m) => (
        <Small key={m.url} color={m.error ? "$color9" : "$color10"}>
          {`${m.name}: ${m.error ? "not answering" : [m.llm ? "thinks" : "", m.tts ? "speaks" : "", m.stt ? "listens" : ""].filter(Boolean).join(", ") || "holds no model yet"}${m.busy ? " (answering now)" : ""}`}
        </Small>   /* DRAFT */
      ))}
      {t.moduleAddresses !== undefined ? (
        <YStack gap={6} marginTop={6}>
          <Eyebrow>AN AI BOARD ON YOUR NETWORK</Eyebrow>
          <XStack gap={8} flexWrap="wrap" alignItems="center">
            <Input flexGrow={1} minWidth={180} value={typed ?? t.moduleAddresses} onChangeText={setTyped} onSubmitEditing={look}
                   placeholder="10.0.0.40" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Action label="Look for it" ink={ink} onPress={look} />
          </XStack>
          <Small>{looking || "Its address on your network (more than one: commas). The hub's own board is found by itself."}</Small>{/* DRAFT */}
        </YStack>
      ) : null}
      <YStack gap={6} marginTop={6}>
        <Eyebrow>THE TIINY</Eyebrow>
        <Input value={tiinyTyped?.url ?? t.tiiny?.url ?? ""} onChangeText={(url) => setTiinyTyped({ ...tiinyTyped, url })}
               placeholder="http://<the house computer>:4000/v1" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.key ?? ""} onChangeText={(key) => setTiinyTyped({ ...tiinyTyped, key })}
                 placeholder={t.tiiny?.keySet ? "its key is kept" : "its key"} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.model ?? t.tiiny?.model ?? ""} onChangeText={(model) => setTiinyTyped({ ...tiinyTyped, model })}
                 placeholder="its thinker, for slow work (or the first)" autoCapitalize="none" autoCorrect={false} />
          <Action label="Look for it" ink={ink} onPress={saveTiiny} />
        </XStack>
        {/* the user, 2026-11-05: a quick model when someone is talking, the big one for work that can take a while */}
        <Input value={tiinyTyped?.quick ?? t.tiiny?.quick ?? ""} onChangeText={(quick) => setTiinyTyped({ ...tiinyTyped, quick })}
               placeholder="its quick thinker, for talking (or the same one)" autoCapitalize="none" autoCorrect={false} />{/* DRAFT */}
        <XStack gap={8} flexWrap="wrap" alignItems="center">
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.asr ?? t.tiiny?.asr ?? ""} onChangeText={(asr) => setTiinyTyped({ ...tiinyTyped, asr })}
                 placeholder="its hearing model (or the board's)" autoCapitalize="none" autoCorrect={false} />
          <Input flexGrow={1} minWidth={140} value={tiinyTyped?.tts ?? t.tiiny?.tts ?? ""} onChangeText={(tts) => setTiinyTyped({ ...tiinyTyped, tts })}
                 placeholder="its voice model (or the board's)" autoCapitalize="none" autoCorrect={false} />
        </XStack>
        {/* C-317: its voice streamed past LiteLLM, which holds a voice back until it is whole */}
        <Input value={tiinyTyped?.stream ?? t.tiiny?.stream ?? ""} onChangeText={(stream) => setTiinyTyped({ ...tiinyTyped, stream })}
               placeholder="its voice, streamed: http://<the house computer>:4001/v1 (or through the address above)" autoCapitalize="none" autoCorrect={false} keyboardType="url" />{/* DRAFT */}
        <Small color={tiinyHealth ? (tiinyHealth.ok ? "$color10" : "$color9") : undefined}>
          {tiinyNote || (!tiinyOn ? "Its address: the house computer's (its LiteLLM), which lists the Tiiny's models with its own, or the Tiiny's own, ending /openai/v1."
            : tiinyHealth?.ok ? `Answering: ${tiinyHealth.models.length} models.` : "Not answering yet.")}
        </Small>{/* DRAFT */}
      </YStack>
      {/* C-303: the voices kept on every phone are made again -- MAKE THE VOICES AGAIN is THE ENGINE ROOM's now (C-330);
          a phone forgets its kept voices when it sees the hub's generation move (platform/voiceFile.ts) */}
      <YStack gap={6} marginTop={6}>
        <Eyebrow>THE VOICES</Eyebrow>
        <EngineRoom page="voices" ink={ink} what={`Generation ${t.voices ?? "?"}. A voice heard once is kept on the phone; making them all again is the hub's.`} />
      </YStack>
      {house ? (
        <YStack gap={6} marginTop={6}>
          <Eyebrow>THE INDEX READS IN</Eyebrow>
          <Choice value={t.indexVoice ?? "n8n"} onPick={voice} ink={ink}
                  options={[["n8n", "Its own voice"], ["module", "A house voice"]]} />
          <Small>{(t.indexVoice ?? "n8n") === "n8n" ? "The INDEX keeps the voice made for it, from your voice server."
            : "The INDEX reads in one of the house boards' voices, without the voice server."}</Small>{/* DRAFT */}
        </YStack>
      ) : null}
      {!t.connected && t.provider !== "module" && t.provider !== "tiiny" ? <Small color="$color8">Talking is not set up yet: add "talk" to server/config.json (README, Talk to your daemon).</Small> : null}
    </Card>
  );
}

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

// ---- C-434, on the site: THE BACKUP -- every HOME and SHARED space kept sealed at THE VAULT, which holds no key. Off until
// turned on; the recovery code is in the answer to turning it on, shown here once and kept nowhere (the user, 2026-11-22). ----
// C-662: once a week (and on PROVE NOW) the hub proves it -- everything taken back from the vault into memory and opened.
type Proof = { at: string; ok: boolean; spaces: number; events: number; files: number; opened: number; wrong: string[] };
// C-672: a new hub (nothing of the household's on it yet: `fresh`) can instead take everything back with the recovery code
type BackupStatus = { on: boolean; vault: string | null; since?: string; spaces?: number; last?: string; error?: string; proved?: Proof | null;
                      fresh?: boolean };
type Restored = { spaces: number; events: number; blobs: number };
export function BackupCard({ ink }: { ink: string }) {
  const [b, setB] = useState<BackupStatus | null>(null);
  const [code, setCode] = useState<string | null>(null), [said, setSaid] = useState(""), [doing, setDoing] = useState<"on" | "restore" | "prove" | null>(null);   // one at a time, each its own word
  const [url, setUrl] = useState(""), [token, setToken] = useState("");
  const [typed, setTyped] = useState(""), [restored, setRestored] = useState<Restored | null>(null);
  useEffect(() => { api<BackupStatus>("/api/settings/backup").then(setB).catch(() => {}); }, []);
  if (!b) return null;
  const setVault = async () => {
    try { setB(await api<BackupStatus>("/api/settings/backup/vault", { url, token })); setToken(""); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
  };
  const prove = async () => {
    if (doing) return;
    setDoing("prove");
    try { setB(await api<BackupStatus>("/api/settings/backup/prove", {})); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  // C-672: restored beside the hub's database; the server starts again and takes it, so wait for it to answer with the backup on
  const restore = async () => {
    if (doing) return;
    setDoing("restore");
    try {
      const x = await api<{ restored: Restored }>("/api/settings/backup/restore", { code: typed });
      setRestored(x.restored); setTyped(""); setSaid("");
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const now = await api<BackupStatus>("/api/settings/backup").catch(() => null);
        if (now?.on) { setB(now); break; }
      }
    }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  const turnOn = async () => {
    if (doing) return;
    setDoing("on");
    try { const x = await api<BackupStatus & { code: string }>("/api/settings/backup/on", {}); setCode(x.code); setB(x); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "");
  return (
    <Card>
      <Eyebrow>BACKUP</Eyebrow>
      {!b.vault ? <>
          <Small>No vault is set for this hub yet: its address, and this household's token there (THE VAULT prints it once). DRAFT</Small>
          <Input value={url} onChangeText={setUrl} placeholder="http://roverbyteseer:4760" autoCapitalize="none" autoCorrect={false}
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
          <Input value={token} onChangeText={setToken} placeholder="the household's token" autoCapitalize="none" autoCorrect={false} secureTextEntry
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
          <Action label="Save" ink={ink} onPress={setVault} />
        </>
        : !b.on ? <>
          <Small>{`Keeps your goals and their ARETE, your journals and the rest of what is the household's sealed at THE VAULT (${b.vault}), which can never read them. You get a recovery code once: with it alone, a new hub gets everything back. DRAFT`}</Small>
          {!restored && doing !== "restore" ? <Action label={doing === "on" ? "Turning on..." : "Turn on"} ink={ink} onPress={turnOn} /> : null}
          {b.fresh && !restored && doing !== "on" ? <>
            <Small>A new hub? Take everything back from THE VAULT instead, with the household's recovery code. What this hub has now is kept aside, never deleted. DRAFT</Small>
            <Input value={typed} onChangeText={setTyped} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false}
                   backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} fontFamily="$mono" />
            <Action label={doing === "restore" ? "Restoring..." : "Restore"} ink={ink} onPress={restore} />
          </> : null}
          {restored ? <Small>{`Restored ${restored.spaces} space(s) -- ${restored.events} event(s), ${restored.blobs} file(s). The companion is starting again with them; this card follows once it answers. DRAFT`}</Small> : null}
        </>
        : <>
          <Small>{`On since ${when(b.since)}: ${b.spaces ?? 0} space(s) kept sealed at ${b.vault}.${b.last ? ` Last kept ${when(b.last)}.` : ""}${b.error ? ` ${b.error}` : ""} DRAFT`}</Small>
          <Small>{!b.proved ? "Not proved yet. Once a week the hub takes everything back from the vault, opens it and checks it against what it holds: a backup is only as good as a restore. DRAFT"
                  : b.proved.ok ? `Proved ${when(b.proved.at)}: every space came back from the vault and opened -- ${b.proved.events} event(s), ${b.proved.files} file(s) held, ${b.proved.opened} opened whole. DRAFT`
                  : `Not proved ${when(b.proved.at)}: ${b.proved.wrong.join("; ")}. DRAFT`}</Small>
          <Action label={doing === "prove" ? "Proving..." : "Prove now"} ink={ink} onPress={prove} />
        </>}
      {code ? <>
        <Small>Your recovery code. Write it down now: it is shown only this once, and kept nowhere. DRAFT</Small>
        <Text fontFamily="$mono" fontSize={17} color="$color12" {...(Platform.OS === "web" ? { userSelect: "text" } : { selectable: true })}>{code}</Text>
        <Action label="I wrote it down" ink={ink} onPress={() => setCode(null)} />
      </> : null}
      {said ? <Small>{said}</Small> : null}
    </Card>
  );
}

// C-415 (the user, 2026-11-18, by multiple choice): each daemon fed, watered, trained and put to bed on its own, or one
// set of cares for every daemon, as it was. DRAFT
function CaresCard({ ink }: { ink: string }) {
  const [cares, setCares] = useState<"daemon" | "shared" | null>(null);
  useEffect(() => { api<{ cares: "daemon" | "shared" }>("/api/cares").then((r) => setCares(r.cares)).catch(() => {}); }, []);
  if (!cares) return null;
  return (
    <Card>
      <Eyebrow>CARES</Eyebrow>
      <Small>Each daemon is fed, watered, trained and put to bed on its own, by the device that carries it. Or one set of cares for all of them. DRAFT</Small>
      <Choice value={cares} options={[["daemon", "Each its own"], ["shared", "Shared"]]} ink={ink}
              onPick={(c) => api<{ cares: "daemon" | "shared" }>("/api/cares", { cares: c }).then((r) => { setCares(r.cares); redrawWidgetNow(); }).catch(() => {})} />
    </Card>
  );
}

// C-260 (DRAFT): beside the companion (an iPad on its side, the Mac), the game can be put away and keeps playing --
// heard meanwhile, or not
function GameAwayCard({ ink }: { ink: string }) {
  const [mute, setMute] = useState(muteAway());
  return (
    <Card>
      <Eyebrow>MUTE THE GAME WHILE IT IS PUT AWAY</Eyebrow>
      <Small>With the game beside the companion, the ‹ on the divider puts the game away and it keeps playing. DRAFT</Small>
      <Choice value={mute} options={[[true, "Yes"], [false, "No"]]} onPick={(v) => { setMute(v); setMuteAway(v); }} ink={ink} />
    </Card>
  );
}
