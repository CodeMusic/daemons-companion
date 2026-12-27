// SETTINGS -- the save, the app, the look, the voice; on the phone THIS PHONE; on the site PAIR A PHONE and AWAY FROM HOME. (C-157: out of App.tsx.)
// C-350 (the user, 2026-11-12, by multiple choice): in four inner tabs -- GENERAL (the save, the weather, the game put
// away), THEME (light or dark, the palette, the accents from the game, the hemisphere), VOICES (who answers, THE MIND)
// and SYSTEM (this app, hosting, pairing, away from home, developer mode).
import { useState } from "react";
import { Text, YStack } from "../../shared/pad/controls";
import { BUILD } from "../../state/data";
import { ALONE, api, ON_PHONE, redrawWidgetNow, SITE_HOME } from "../../platform/net";
import { useWidgetConfig } from "../../state/widgetConfig";   // C-739
import { Card, Choice, Eyebrow, Segments, Small, useHeld } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { muteAway, setMuteAway } from "../../state/away";
import { ambienceOn, setAmbienceOn } from "../../state/ambience";   // C-849
import { startAmbience, stopAmbience } from "../../sound/ambience";
import { atLaunch, PAD_READY, setAtLaunch, setPadMode, usePadMode, type Launch, type PadMode } from "../../state/padmode";   // C-696
import { DevModeCard } from "../../shared/ui/devpanel";
import { MindCard } from "./Mind";   // C-307 (was C-280's PhoneMind)
import { MindAtWork } from "./MindMap";   // C-319
import { PerspectiveCard } from "./Perspective";   // C-588
import { HoardSettingsCard } from "./Hoard";   // C-601
import { HomeAssistantCard } from "../places/Home";
import { ThemeSettings } from "./Theme";   // C-349, C-350
import { usePlace } from "../../state/place";
import { AloneSettings, CompanionOnAComputerCard, LeaveCompanionCard } from "./Alone";
import { SavePathSettings } from "./SavePath";
import { WeatherCard } from "./Weather";
import { TalkSettingsCard } from "./Talk";
import { PairCard, RelayCard } from "./Pairing";
import { BackupCard } from "./Backup";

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
          {ALONE ? null : <AmbienceCard ink={ink} />}{/* C-849 */}
          {PAD_READY && ON_PHONE ? <HandheldCard ink={ink} /> : null}{/* C-696 */}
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

// C-415 (the user, 2026-11-18, by multiple choice): each daemon fed, watered, trained and put to bed on its own, or one
// set of cares for every daemon, as it was. DRAFT
function CaresCard({ ink }: { ink: string }) {
  const [got, setGot] = useApi<{ cares: "daemon" | "shared" }>("/api/cares");   // C-752
  const cares = got?.cares ?? null;
  if (!cares) return null;
  return (
    <Card>
      <Eyebrow>CARES</Eyebrow>
      <Small>Each daemon is fed, watered, taught and put to bed on its own, by the device that carries it. Or one set of cares for all of them. DRAFT</Small>
      <Choice value={cares} options={[["daemon", "Each its own"], ["shared", "Shared"]]} ink={ink}
              onPick={(c) => api<{ cares: "daemon" | "shared" }>("/api/cares", { cares: c }).then((r) => { setGot(r); redrawWidgetNow(); }).catch(() => {})} />
    </Card>
  );
}

// C-260 (DRAFT): beside the companion (an iPad on its side, the Mac), the game can be put away and keeps playing --
// heard meanwhile, or not
// C-849: the hub's ambient set, played here, quiet under everything
function AmbienceCard({ ink }: { ink: string }) {
  const [on, setOn] = useState(ambienceOn());
  return (
    <Card>
      <Eyebrow>AMBIENCE</Eyebrow>
      <Small>This season's music from the hub, in this month's key, quiet under everything. It rests while sleep sounds play. DRAFT</Small>
      <Choice value={on} options={[[true, "On"], [false, "Off"]]} ink={ink}
              onPick={(v) => { setOn(v); setAmbienceOn(v); if (v) startAmbience().catch(() => {}); else stopAmbience(); }} />
    </Card>
  );
}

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

// C-696 (the user, 2026-11-30): what the app opens on, and the companion used with buttons -- on Android. DRAFT
function HandheldCard({ ink }: { ink: string }) {
  const [launch, setLaunch] = useState<Launch>(atLaunch());
  const mode = usePadMode();
  return (
    <Card>
      <Eyebrow>AT LAUNCH</Eyebrow>
      <Small>What DAEMONS opens on. GAME goes straight on from your save. DRAFT</Small>
      <Choice<Launch> value={launch} options={[["companion", "Companion"], ["game", "Game"]]} onPick={(l) => { setLaunch(l); setAtLaunch(l); }} ink={ink} />
      <YStack height={8} /><Eyebrow>HANDHELD MODE</Eyebrow>
      <Small>The buttons move through the companion, and the game fills the screen. Auto is on where a controller is built in. DRAFT</Small>
      <Choice<PadMode> value={mode} options={[["auto", "Auto"], ["on", "On"], ["off", "Off"]]} onPick={setPadMode} ink={ink} />
      <Small color="$color10">A presses, B goes back, L and R turn the tabs, START opens the menu, R2 swaps the game and the companion. In the game, L2 opens the menu. DRAFT</Small>
    </Card>
  );
}
