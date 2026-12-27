// C-05: the companion's app -- Today, Goals and Daemon, against the local server (server/, npm start). It runs as a
// local site first (npm run web) and builds to iOS from the same code later. The daemon art is DAEMONS' own, drawn
// pixel for pixel.
// C-20: on Tamagui. The whole app sits in today's theme (tamagui.config.ts): $color9 is the day's colour, $color1 to
// $color8 its tints, $color10 to $color12 its shades -- so the app wears the day, as the device does.
// C-288: Shell wires together what lives in shell/ -- the tab strip, the beside split's panes and sizes, and the
// background syncs.
import { StatusBar } from "expo-status-bar";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, useColorScheme, useWindowDimensions } from "react-native";
import { TamaguiProvider, Theme } from "tamagui";
import { ScrollView, Text, XStack, YStack } from "./shared/pad/controls";
import { SCREEN } from "./state/data";
import { forgetPlaces, forgetScroll, keepScroll } from "./state/place";   // C-309
import { loadLook, LOOK, lookHeard, PALETTE } from "./state/look";
import { loadAccent, useAccentSetting, useUnlocked, wornAccent } from "./state/accent";   // C-349
import { AccentBand } from "./shared/ui/accentBand";   // C-349
import { ALONE, api, KEYED, KEPT, loadConnection, OFFLINE, ON_PHONE, onUnpaired } from "./platform/net";
import { bumpFresh } from "./platform/useApi";   // C-344
import { DaemonScreen } from "./damagotchi/Daemon";
import { ChatOver } from "./damagotchi/chat/ChatScreen";   // C-795
import { useNews } from "./damagotchi/news";
import { openWhatsNew, useWhatsNewDue, WhatsNewOverlay } from "./shared/ui/whatsnew";   // C-318
import { JourneyScreen } from "./lifemanagement/Journey";   // C-298: GOALS and the JOURNAL
import { LibraryScreen } from "./screens/library/Library";
import { PairScreen } from "./screens/settings/Pair";
import { GameView } from "./screens/game/Game";
import { FoundBeside, useFound } from "./screens/game/Found";
import { PlacesScreen } from "./screens/places/Places";
import { AetherScreen } from "./screens/aether/Aether";   // C-674: THE AETHER
import { SettingsScreen } from "./screens/settings/Settings";
import { TodayScreen } from "./screens/today/Today";
import { ProfileScreen } from "./screens/you/You";
import config, { DAYS, RAINBOW_COLOURS, WEEK_COLOURS } from "./tamagui.config";
import { SHOWN_TABS, TABS, Today } from "./state/types";
import { DayContext, InkContext, onColour, Stuck } from "./shared/ui/ui";
import { PageCatch } from "./shared/ui/catch";   // C-802
import { voiceFor } from "./sound/tuneSound";
import { muteAway } from "./state/away";
import { useDev } from "./state/dev";       // C-268
import { Logs } from "./shared/ui/devpanel";
import { DevScreen } from "./screens/dev/Dev";                  // C-275: </>
import { Received } from "./shared/ui/received";   // C-261
import { BattleOverlay } from "./shared/ui/battle";   // C-328
import { HowToOverlay, openHowTo, showHowToWith, type HowTo } from "./shared/ui/howto";          // C-264; C-339
import MENU from "./modules/daemons-menu";                    // C-264: the menu bar's Help
import { TabStrip } from "./shell/TabStrip";
import { fingers, PadMenu, useButtons, useShellButtons } from "./shell/PadMenu";   // C-696
import { PadBar, PadHidden } from "./shared/pad/join";
import { atLaunch, useHandheld } from "./state/padmode";
import { Divider, Edge, LogsDivider, LogsEdge } from "./shell/panes";
import { isBeside, useLogsPane, useSplitPane } from "./shell/split";
import { useBackgroundSync, useDeepLinks, useSiteHeard } from "./shell/sync";
import { SitePane } from "./shared/ui/SitePane";   // C-739
import { TalkWave } from "./shared/ui/TalkWave";   // C-739
import { startLending } from "./platform/lend";   // C-360
import { ambienceOn } from "./state/ambience";   // C-849
import { startAmbience } from "./sound/ambience";
let menuHowTo: (() => void) | null = null;                    // C-264: Shell's HOW TO PLAY, which brings the game panel into view

type Tab = (typeof TABS)[number];
// C-696: a handheld's screen is short and has no status bar over it
const HEADER_TOP = (inHand: boolean) => (inHand ? 10 : Platform.OS === "android" ? 40 : ON_PHONE ? 60 : 24);

// C-287: every tab but GAME, by name -- one page each (GAME is mounted once, outside the page's scroll: C-187). A view
// returns null while it cannot be shown: TODAY until its data has come, </> outside DEVELOPER MODE.
type TabProps = { ink: string; today: Today | null; reload: () => void; setTab: (t: Tab) => void; devOn: boolean };
const TAB_VIEW: Record<Exclude<Tab, "game">, (p: TabProps) => React.JSX.Element | null> = {
  today: ({ today, reload, ink, setTab }) => (today ? <TodayScreen today={today} reload={reload} ink={ink} goTo={setTab} /> : null),
  journey: ({ reload, ink }) => <JourneyScreen reload={reload} ink={ink} />,
  daemon: ({ ink, setTab }) => <DaemonScreen ink={ink} goSettings={() => setTab("settings")} />,
  places: ({ ink, setTab }) => <PlacesScreen ink={ink} goSettings={() => setTab("settings")} />,
  aether: ({ ink }) => <AetherScreen ink={ink} />,   // C-674
  you: () => <ProfileScreen />,
  library: () => <LibraryScreen />,
  settings: ({ ink }) => <SettingsScreen ink={ink} />,
  dev: ({ ink, devOn }) => (devOn ? <DevScreen ink={ink} /> : null),   // C-275
};

function Shell() {
  // the page's width in points, never "100%": inside a vertical ScrollView on iOS a percentage is not resolved, and on an
  // iPad (wider than the 720 cap) every line of the books was laid out at its full length and ran off the right edge
  // (seen on an iPad, 2026-10-25)
  const { width, height } = useWindowDimensions();
  const beside = isBeside(width, height);                     // C-189
  const dev = useDev();                                       // C-268: DEVELOPER MODE's LOGS, at the right
  const logs = useLogsPane(width, beside, dev.on);
  const { away, besideWidth, gameAway, companionAway, putAway, drag } = useSplitPane(width, beside, logs.logsRoom);   // C-260
  const narrowHeader = (beside ? besideWidth : width) < 420;   // C-264: the header's HOW TO PLAY as "?" where it is narrow
  const pageWidth = beside && !gameAway ? besideWidth : Math.min(720, width);
  // C-264: HOW TO PLAY from the companion's header -- over the game panel, which is brought into view for it (GAME on a
  // phone, the game side brought back beside); on the site, over the page
  const howToPlay = (h: HowTo = "choose") => {
    if (ON_PHONE && !beside) setTab("game");
    else if (gameAway) putAway("none");
    openHowTo(h);
  };
  const [tab, setTab] = useState<Tab>(() => (atLaunch() === "game" ? "game" : "today"));   // C-696: AT LAUNCH
  useEffect(() => { menuHowTo = howToPlay; showHowToWith(howToPlay); return () => { menuHowTo = null; showHowToWith(null); }; });   // C-264: the menu bar's Help, here; C-339: WHAT'S NEW's manuals
  useDeepLinks(setTab);                                       // C-176
  useEffect(() => { if (beside && tab === "game") setTab("today"); }, [beside, tab]);
  useEffect(() => { if (!ALONE && ambienceOn()) startAmbience().catch(() => {}); }, []);   // C-849: AMBIENCE, if it was left on
  useEffect(() => { if (!dev.on && tab === "dev") setTab("settings"); }, [dev.on, tab]);   // C-275: </> goes with DEVELOPER MODE
  const [today, setToday] = useState<Today | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    // C-802: an answer clears the last failure (it stood over every tab until the app was closed); the hint about
    // starting the server is for the site's own computer, never a phone's
    api<Today>("/api/today").then((t) => { setToday(t); setError(""); voiceFor(t.edition); })   // T-425: the save's own instrument
      .catch((e) => setError(ON_PHONE ? e.message : `${e.message} -- is the server running? (./bindCompanion.sh)`));
  }, []);
  useEffect(reload, [reload]);
  // C-802: while the companion has not answered, asked again every few seconds, so its answer clears the failure by itself
  useEffect(() => { if (!error) return; const t = setInterval(reload, 5000); return () => clearInterval(t); }, [error, reload]);
  // C-86: a screen first drawn from what the phone kept is drawn again when the companion's fresher answer arrives --
  // C-344: in place (useFresh), never by re-making the page, which emptied every card and made the panels jump
  // the tab already open, tapped again: back to its own first page -- out of a book to the LIBRARY (the user, 2026-10-28)
  const [again, setAgain] = useState(0);
  // C-309: the reader's places are kept outside the page (state/place.ts), so the tab tapped again forgets them itself
  const pickTab = (t: Tab) => { if (t === tab) { forgetPlaces(t); forgetScroll(t); setAgain((n) => n + 1); } setTab(t); };
  const redraw = useCallback((_f: (n: number) => number) => bumpFresh(), []);
  useBackgroundSync(reload, redraw);                        // C-62, C-55, C-56, C-27, C-48, C-100, C-87
  useSiteHeard(reload, redraw);                             // C-261
  useEffect(() => { startLending(); }, []);                  // C-360: THIS PHONE IN THE MESH, as its setting allows
  // C-92: away from the companion, a toast once -- dismissed, a small AWAY in the title bar, which brings it back
  const [toastGone, setToastGone] = useState<string | null>(null);
  // Today's theme, by name; before the server answers, the paper alone. On the site, ?day=tuesday shows another day's
  // theme, to look at all seven without waiting a week.
  const asked = Platform.OS === "web" ? new URLSearchParams(globalThis.location?.search ?? "").get("day")?.toLowerCase() : null;
  const day = asked && DAYS.includes(asked) ? asked
    : today && DAYS.includes(today.day.day.toLowerCase()) ? today.day.day.toLowerCase() : null;
  const rainbow = PALETTE === "rainbow";                                      // C-90
  const dayColour = day ? (rainbow ? RAINBOW_COLOURS : WEEK_COLOURS)[day] : "#5b6b8c";
  const dayTheme = day ? (rainbow ? `${day}rainbow` : day) : null;
  // C-752: one value while the day stands -- a new object on every render redrew every useDay() under it
  const dayValue = useMemo(() => ({ theme: dayTheme, colour: dayColour, ink: onColour(dayColour) }), [dayTheme, dayColour]);
  // C-349: an accent from the game dresses the app over the day's colour; the day keeps the daily signal (DayContext)
  useEffect(() => { loadAccent(); }, []);
  const accentSetting = useAccentSetting();
  const unlocked = useUnlocked();
  const worn = wornAccent(accentSetting.mode, unlocked);
  const ink = onColour(worn ? worn.colours.main : dayColour);
  const showToast = !!OFFLINE && toastGone !== OFFLINE;
  const newsBanner = useNews(() => setTab("daemon"), ink);  // C-154
  const whatsNewDue = useWhatsNewDue();                      // C-318
  const [saved, setSaved] = useState(0);                    // C-189: each save the game writes, read again beside it
  const found = useFound(saved);

  // C-187, C-189: the game is mounted once, in one place, whatever the shape (never inside the page's scroll, and never
  // remounted by turning the iPad, which would lose what was played since the last save): on its side the game is on the
  // left and the companion -- its header, tabs and page -- on the right; upright, the header sits above the game on GAME
  // C-696: on a handheld the buttons turn the tabs and swap the game and the companion, and the game played fills the screen
  const inHand = useHandheld();
  const tabs = [...(beside ? SHOWN_TABS.filter((t) => t !== "game") : SHOWN_TABS), ...(dev.on ? ["dev" as const] : [])];
  const pad = useShellButtons({ tab, tabs, pickTab });
  useButtons({ width, height, colour: worn ? worn.colours.main : dayColour });
  const alone = inHand && pad.playing;
  const page = (
    <YStack {...fingers} flex={1} backgroundColor="$color2" flexDirection={beside ? "row" : "column-reverse"}>
      {/* put away, the game keeps a sliver on screen: a web view out of sight stops drawing, and the game with it */}
      {ON_PHONE ? <YStack flex={gameAway ? undefined : 1} width={gameAway ? 2 : undefined} overflow="hidden"
                              display={beside || tab === "game" ? "flex" : "none"}
                              paddingTop={beside ? 24 : 0} backgroundColor="#0f1115">
        <PadHidden hidden={!beside && tab !== "game"}>
        <GameView active={beside || tab === "game"} ink={ink} onSaved={() => setSaved((n) => n + 1)}
                  muted={gameAway && muteAway()} held={pad.menu} /></PadHidden></YStack> : null}
      {beside && away === "none" ? <Divider drag={drag} putAway={putAway} /> : null}
      {gameAway ? <Edge side="left" putAway={putAway} /> : null}
      {companionAway ? <Edge side="right" putAway={putAway} /> : null}
      <YStack flex={(!beside && tab !== "game") || gameAway ? 1 : undefined} width={beside && !gameAway ? besideWidth : undefined}
              display={companionAway || alone ? "none" : "flex"}>
        <PadBar>
        <YStack paddingTop={HEADER_TOP(inHand)} paddingHorizontal={20} borderBottomWidth={3} borderBottomColor={dayColour} backgroundColor="$color1">
          <XStack alignItems="center">
            <Text fontFamily="$mono" fontSize={13} letterSpacing={2} fontWeight="600" color="$color10">DAEMONS · companion</Text>
            <YStack flex={1} />
            {OFFLINE && !showToast ? (
              <YStack marginLeft={10} role="button" cursor="pointer" onPress={() => setToastGone(null)}
                      paddingHorizontal={10} paddingVertical={2} borderRadius={999} borderWidth={1.5}
                      borderColor="$color11" backgroundColor="$color3">
                <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} fontWeight="700" color="$color11">AWAY</Text>
              </YStack>
            ) : null}
            {/* C-318 (the user, 2026-11-11: "having that button as 'whats new' all the time is better, and you access the how
                to play via the game menu"): always WHAT'S NEW, lit until this build's notes are read; HOW TO PLAY is GAME's
                title and the menu bar's Help (C-264) */}
            <YStack marginLeft={10} paddingHorizontal={8} paddingVertical={3} borderRadius={999} borderWidth={1.5}
                    borderColor={whatsNewDue ? "#d9a74a" : "$color9"} backgroundColor={whatsNewDue ? "rgba(217,167,74,0.14)" : undefined}
                    cursor="pointer" role="button" aria-label="what's new" onPress={openWhatsNew}>
              <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} fontWeight="700" color={whatsNewDue ? "#d9a74a" : "$color11"}>
                {narrowHeader ? "✦ NEW" : "✦ WHAT'S NEW"}</Text>
            </YStack>
            <YStack marginLeft={6} padding={4} cursor="pointer" role="button" aria-label="settings"
                    onPress={() => setTab(tab === "settings" ? "today" : "settings")}>
              <Text fontSize={20} lineHeight={22} color={tab === "settings" ? "$color12" : "$color10"}>⚙</Text>
            </YStack>
          </XStack>
          <TabStrip tab={tab} setTab={pickTab} tabs={tabs} />
        </YStack>
        </PadBar>
        {worn ? <AccentBand colours={worn.colours} /> : null}{/* C-349: the place's four colours, under the day's rule */}
        {beside ? <FoundBeside {...found} /> : null}
        {/* C-344: a sync no longer re-makes the page (it stays where it was); only the tab tapped again does */}
        {tab !== "game" ? <ScrollView key={again} ref={(r: any) => { SCREEN.scroller = r; }} contentContainerStyle={{ padding: 20, width: pageWidth, alignSelf: "center" }}
                                      scrollEventThrottle={100} onScroll={(e) => keepScroll(tab, e.nativeEvent.contentOffset.y)}>
          {error ? <Stuck error={error} ink={ink} /> : null}
          <Fragment key={tab}><PageCatch ink={ink} onHome={() => setTab("today")}>{TAB_VIEW[tab]({ ink, today, reload, setTab, devOn: dev.on })}</PageCatch></Fragment>{/* C-802 */}
        </ScrollView> : null}
        {newsBanner}
        {showToast ? (
          <XStack position="absolute" left={16} right={16} bottom={ON_PHONE ? 36 : 20} alignItems="center" gap={10}
                  padding={14} borderRadius={10} backgroundColor="$color12" maxWidth={720} alignSelf="center">
            <Text flex={1} fontSize={13} color="$color1">
              {`Away from the companion: this is what the phone kept on ${new Date(OFFLINE!).toLocaleString()}.${KEPT.queue.length ? ` ${KEPT.queue.length} kept to send.` : ""}`}
            </Text>
            <YStack role="button" cursor="pointer" padding={6} onPress={() => setToastGone(OFFLINE)}>
              <Text fontSize={16} fontWeight="700" color="$color1">✕</Text>
            </YStack>
          </XStack>
        ) : null}
        <ChatOver />{/* C-795: a conversation, over this column alone -- never the game's */}
      </YStack>
      {logs.showLogs ? <LogsDivider drag={logs.dragLogs} putAway={() => logs.logsPutAway(true)} /> : null}
      {logs.showLogs ? <YStack width={logs.logsWidth} backgroundColor="$color1" paddingTop={24}><Logs /></YStack> : null}
      {beside && dev.on && logs.logsAway ? <LogsEdge bringBack={() => logs.logsPutAway(false)} /> : null}
      {pad.menu ? <PadMenu playing={pad.playing} hasGame={tabs.includes("game")} colour={worn ? worn.colours.main : dayColour} close={pad.close} swap={pad.swap}
                           settings={() => setTab("settings")} howTo={() => howToPlay()} /> : null}{/* C-696 */}
      <StatusBar style="auto" hidden={inHand} />{/* C-144: as the look is -- wearLook() tells the phone */}
      <Received />{/* C-261: over everything, the game too */}
      <BattleOverlay />{/* C-328: a battle request to this device, and the battle, over every screen */}
      <SitePane setTab={setTab} />{/* C-739: a site opened from the widget, over everything */}
      <TalkWave setTab={setTab} />{/* C-739: TALK, from the lock screen */}
      {/* C-318: over the whole app, below the status bar -- inside the companion's column it was squeezed into the header
          while GAME was open */}
      <YStack position="absolute" top={ON_PHONE && !inHand ? 50 : 0} left={0} right={0} bottom={0} pointerEvents="box-none" zIndex={950}>
        <WhatsNewOverlay />
      </YStack>
      {!ON_PHONE ? <HowToOverlay playing={false} /> : null}{/* C-264: the site has no game panel: over the page */}
    </YStack>
  );
  const inked = <DayContext.Provider value={dayValue}>
    <InkContext.Provider value={ink}>{page}</InkContext.Provider></DayContext.Provider>;   // the day's ink for every key and banner
  const theme = worn ? worn.theme : dayTheme;                                 // C-349: the accent, or the day
  return theme ? <Theme name={theme as any}>{inked}</Theme> : inked;
}

// C-696: pairing, before there is a shell: the buttons work here too
function Pairing({ onPaired }: { onPaired: () => void }) {
  const { width, height } = useWindowDimensions();
  useButtons({ width, height, colour: "#d9a441" });
  return <PairScreen onPaired={onPaired} />;
}

export default function App() {
  // C-53: on the phone, pair first; on the site, the server is this machine
  const [paired, setPaired] = useState<boolean | null>(KEYED ? null : true);   // C-170: a site away from home pairs too
  useEffect(() => { onUnpaired(() => setPaired(false)); loadConnection().then(setPaired).catch(() => setPaired(false)); }, []);
  // C-264: HOW TO PLAY from the menu bar's Help (the iPad's, and the Mac's for the iPad app on it) -- over the game panel
  // once there is one, and over the pairing before it
  useEffect(() => {
    const s = MENU?.addListener("onHowToPlay", () => (menuHowTo ?? openHowTo)());
    // the Simulator's taps never reach the menu bar's menus: a debug build can send the command itself
    const t = __DEV__ && process.env.EXPO_PUBLIC_DAEMONS_TRY_MENU === "1" ? setTimeout(() => MENU?.tryHowToPlay?.(), 5000) : undefined;
    return () => { s?.remove(); clearTimeout(t); };
  }, []);
  // C-144: the paper or the night -- chosen, or AUTO as the phone or the computer is set
  const [look, seeLook] = useState(LOOK);
  useEffect(() => { const f = () => seeLook(LOOK); lookHeard.add(f); loadLook().then(f); return () => { lookHeard.delete(f); }; }, []);
  const system = useColorScheme();
  const scheme = look === "auto" ? (system === "dark" ? "dark" : "light") : look;
  useEffect(() => {   // the site's own pieces too: its scroll bars, and the page behind the app
    if (ON_PHONE || typeof document === "undefined") return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = scheme === "dark" ? "#16181c" : "#f6f4ee";
  }, [scheme]);
  return (
    <TamaguiProvider config={config} defaultTheme={scheme}>
      <Theme name={scheme}>
        {paired === null ? null : paired ? <Shell /> : <Pairing onPaired={() => setPaired(true)} />}
        {paired === false ? (   // C-264: the books over the pairing, below the status bar as the header is
          <YStack position="absolute" top={ON_PHONE ? 60 : 0} left={0} right={0} bottom={0} pointerEvents="box-none">
            <HowToOverlay playing={false} />
          </YStack>
        ) : null}
      </Theme>
    </TamaguiProvider>
  );
}
