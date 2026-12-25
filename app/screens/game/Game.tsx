// C-187: GAME -- DAEMONS played in the app (docs/ONEAPP.md), as the playground plays it: the mGBA core through
// EmulatorJS in a web view, the ROM made on this device from the player's own (game/rom.ts). The page is written next to
// the ROM in the app's documents and opened from there, so the emulator reads the ROM as a file beside it.
// The save is the companion's (C-188's one save): hosting alone's daemons.sav. It is put into the game when the game
// starts, and taken out of the game the moment it saves (C-261: its save read each second, taken once it holds still)
// and whenever the game is left -- so what the game writes is what TODAY, the widget and the INDEX read. Each save the
// game makes is SYNCed at once, and what SYNC writes goes into the running game too (server/src/game/live.ts): play
// never stops for it. The game is paused whenever another tab is shown.
// A newer release, once published, shows as a strip above the game: one tap makes it from the player's original kept
// here, and the game starts again from the same save.
import { GameTitle, type TitleChoice } from "./GameTitle";
import { LinkView } from "./Link";                                          // C-221
import { useEffect, useReducer, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import { useLowPowerMode } from "../../platform/power";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { sayGame } from "../../shared/pad/game";   // C-696
import { LAYER } from "../../shared/pad/layer";
import { atLaunch, PAD_READY, useHandheld } from "../../state/padmode";
import { freshPatches, hasOriginal, heldGame, heldGames, keyOf, makeGame, makeTestingBuild, testingBuilds, updateFor, updateGame, type Game, type Step } from "../../game/rom";
import { GATE } from "../../game/gate";
import { PAGE } from "../../game/page";
import { agreed, b64Of, bytesOf, followed, gameDir, keepHere, keepThere, mirrorIn, mirrorOut, moving, noneThere, type Of, onTwoSaves, paired, place, titleOf, saveFile, twoSaves, sendMine, takeTheirs, writePage } from "../../game/save";
import { ALONE, api, LOCAL } from "../../platform/net";
import { reportInPlay, type Reporting } from "../../game/inplay";   // C-493
import { Platform } from "react-native";
import { choosePlaying, copyToTesting, placed, putSave, saveFile as saveOf } from "../../game/slots";   // C-837
import { type GameId, GAMES, editionOf, gameId4, isTesting } from "../../../server/src/game/games";
import { sha1 } from "../../../server/src/game/hash";
import { savePoint } from "../../../server/src/game/mirror";
import { applyPlan, livePlan } from "../../../server/src/game/live";       // C-261
import { heardSync } from "../../shared/ui/received";
import PAD from "../../modules/daemons-pad";                              // C-263
import { HowToOverlay, openHowTo, useHowTo } from "../../shared/ui/howto";          // C-264
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { devLog, devStats, useDev } from "../../state/dev";                 // C-268

const STEPS: Record<Step, string> = { reading: "Reading your game...", checking: "Checking which game it is...",   // DRAFT
  fetching: "Fetching the DAEMONS patch...", patching: "Making DAEMONS from it...", keeping: "Keeping it on this device..." };

// The game, kept mounted while the app runs (hidden, and paused, on the other tabs)
// `muted`: put away beside the companion with MUTE THE GAME WHILE IT IS PUT AWAY on (C-260)
// `held`: a handheld's menu is open over it (C-696), so it waits as it does under a book
export function GameView({ active, ink, onSaved, muted = false, held: waiting = false }: { active: boolean; ink: string; onSaved?: () => void; muted?: boolean; held?: boolean }) {
  const [game, setGame] = useState<Game | null>(() => heldGame());
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState<string | null>(null);
  const web = useRef<WebView>(null);
  const started = useRef(false);
  const [running, setRunning] = useState(false);          // C-493: the emulator started (started.current, as a state)
  const inPlay = useRef<{ id: string; r: Reporting | null } | null>(null);
  const given = useRef("");                              // the save as the game last had it (put in, or written out)
  const [update, setUpdate] = useState<ReturnType<typeof updateFor>>(null);
  const [refused, setRefused] = useState<{ b64: string; why: string } | null>(null);   // C-215: the mirror said another game
  const [keptSaid, setKeptSaid] = useState("");
  const offered = useRef(false);                          // asked once a session; "Not now" is not asked again
  const onRefused = (b64: string, why: string) => { if (offered.current) return; offered.current = true; setRefused({ b64, why }); };
  const keepIt = async () => {
    if (!refused) return;
    try { await keepThere(refused.b64); keepHere(true); setRefused(null); setKeptSaid("Kept on the companion as its own save; each save here keeps it there too. Choose it in SETTINGS, YOUR SAVES."); }
    catch (e) { setKeptSaid((e as Error).message); }
  };
  // C-838: this device's save and the companion's, one behind the other: the player says which to go on from
  // C-837: every save read, kept or sent here is `key`'s, the game this page plays -- whatever was chosen since. `shown` is
  // the one on the page now, asked again after a wait: a game's save is never put into another's page
  const key = game ? keyOf(game) : null, shown = useRef(key); shown.current = key;
  const [, heardTwo] = useReducer((n: number) => n + 1, 0), [twoSaid, setTwoSaid] = useState("");
  useEffect(() => onTwoSaves(heardTwo), []);
  const two = twoSaves(key);
  const settle = async (which: () => Promise<void>) => {
    setTwoSaid("One moment...");
    try { await which(); setTwoSaid(""); if (started.current) await resume(); } catch (e) { setTwoSaid((e as Error).message); }
  };
  const [pace, setPace] = useState<{ drawn: number; ran: number | null; sound: string } | null>(null);   // the speed readout
  // the title (GameTitle.tsx): GAME opens on it, and PLAY starts the emulator -- once a session; leaving the tab and
  // coming back finds the game where it was
  const [playing, setPlaying] = useState(() => atLaunch() === "game" && !!heldGame() && saveFile().exists);   // C-696: AT LAUNCH: GAME, past the title when there is a save
  const playingNow = useRef(playing); playingNow.current = playing;
  const play = () => { if (busyWith.current || step) return; playingNow.current = true; setPlaying(true); };
  const busyWith = useRef(false);                         // C-837: a game being changed: PLAY waits for it
  const [picking, setPicking] = useState(false);          // C-837: GAMES, the list of what this device can play
  const [asking, setAsking] = useState<{ said: string; of: Of } | null>(null);   // C-837: which game is the one save of
  const [placeSaid, setPlaceSaid] = useState("");
  const [linking, setLinking] = useState(false);          // C-221: THE LINK CABLE, the hub running both games
  const lowPower = useLowPowerMode();                     // C-258
  // C-263: a controller held -- the app hears it come and go (and its buttons), and the game takes the controller's
  // layout then, or when CONTROLLER is pressed; ON-SCREEN CONTROLS goes back
  const [held, setHeld] = useState<string[]>(() => { try { return PAD?.held() ?? []; } catch { return []; } });
  const [taco, setTaco] = useState(() => held.length > 0);
  const tacoNow = useRef(taco);
  useEffect(() => {
    if (!PAD) return;
    const a = PAD.addListener("onPad", (e) => { setHeld(e.held); setTaco(e.held.length > 0); });
    const b = PAD.addListener("onButton", (e) => { if (started.current && (!e.v || !PAD_READY || LAYER.gaming())) web.current?.injectJavaScript(`window.padInput(${e.b},${e.v}); true;`); });   // C-696: on a handheld, only while the game has the buttons
    return () => { a.remove(); b.remove(); };
  }, []);
  useEffect(() => { tacoNow.current = taco; if (started.current) web.current?.injectJavaScript(`window.setTaco(${taco}); true;`); }, [taco]);
  // C-264: HOW TO PLAY over the game panel -- the game held still while a book is open over it, and going on after
  const how = useHowTo(), reading = how !== "closed" || waiting;
  const wasReading = useRef(false);
  const dev = useDev();                                  // C-268: the workings shown only in DEVELOPER MODE
  const [startWhy, setStartWhy] = useState("");          // C-257: what EmulatorJS warned of while starting
  useEffect(() => { if (started.current) web.current?.injectJavaScript(`window.muteGame(${muted}); true;`); }, [muted]);
  // C-259: back to the title -- the save taken out first, as leaving a tab does, then the emulator let go
  const toTitle = async () => {
    if (started.current) await new Promise<void>((done) => {
      const t = setTimeout(() => { handed.current = null; done(); }, paired() ? 8000 : 1500);
      handed.current = () => { clearTimeout(t); handed.current = null; done(); };
      web.current?.injectJavaScript("window.pauseGame(); true;");
    });
    started.current = false; setPace(null); setStartWhy(""); setPlaying(false);
    setRunning(false); inPlay.current?.r?.stop(true); inPlay.current = null;   // C-493: goodbye to the hub's IN PLAY
  };

  // C-696: on a handheld the game fills the screen and has the buttons while it is played; the menu has the way to its title
  const inHand = useHandheld();
  useEffect(() => { if (PAD_READY && !linking) sayGame(playing && !!game, toTitle); });
  useEffect(() => () => sayGame(false, null), []);
  useEffect(() => { if (started.current && PAD_READY) web.current?.injectJavaScript(`window.setOwnPad(${inHand}); true;`); }, [inHand]);

  useEffect(() => {                                       // a newer release, as published now
    if (game) freshPatches().then(() => setUpdate(updateFor(game)));
  }, [game]);
  const [testing, setTesting] = useState<string | null>(null);   // C-216: the paired companion's testing build, by version
  useEffect(() => { if (paired()) testingBuilds().then((m) => setTesting(m?.version ?? null)); }, []);

  useEffect(() => {                                       // the page beside the ROM
    if (!game) return;
    setPage(writePage(PAGE, keyOf(game)));
  }, [game]);
  // C-837: on the title, never while a game runs -- each game given its own save, once it is known which the one save is of
  const look = async () => {
    const m = await moving(() => !playingNow.current);
    if (playingNow.current) return;
    const at = m.state === "ask" && m.save ? `${m.save.playTime} played${m.save.place ? `, ${m.save.place}` : ""}` : "";
    setAsking(m.state !== "ask" ? null : { of: m.of, said:   // DRAFT
      m.of === "companion" ? `Your companion's save is not the same as this device's${at ? `: ${at}` : ""}. Which game is your companion's from?`
      : m.of === "device" ? `This device's save is not the same as your companion's${at ? `: ${at}` : ""}. Which game is this device's from?`
      : `Each game keeps its own save now. Which game is your save from? The others start new. ${at ? `Your save: ${at}.` : ""}` });
  };
  useEffect(() => { if (game && active && !playing) void look(); }, [game?.sha1, active, playing]);
  const answer = async (g: GameId) => {
    setPlaceSaid("One moment...");
    try { setPlaceSaid(await place(g, asking?.of)); await look(); } catch (e) { setPlaceSaid((e as Error).message); }
  };
  const showing = (g: Game) => { started.current = false; given.current = ""; if (followed(keyOf(g))) LOCAL?.setEdition(g.edition); setGame(g); };   // the page reloads, with that game's save
  // One of the four chosen: played if it is here, a testing build made first when there is none yet or a newer one is out
  // `copy`: a testing game with no save starts from its release's -- once the companion has said it has none either
  const pick = async (g: GameId, copy = false) => {
    if (step || busyWith.current) return;
    busyWith.current = true;
    setError("");
    try {
      if (copy) { await noneThere(g); copyToTesting(g); }
      const here = heldGame(g);
      if (isTesting(g) && testing && here?.release !== testing) showing(await makeTestingBuild(editionOf(g), setStep));
      else if (here) { choosePlaying(g); showing(here); }
      setPicking(false);
    } catch (e) { setError((e as Error).message); } finally { busyWith.current = false; setStep(null); }
  };
  const handed = useRef<(() => void) | null>(null);       // waiting on the save the game hands over on leaving
  // C-261: a word to the page and its answer, by id (a snapshot of the game, the game put back)
  const asks = useRef(new Map<string, (m: any) => void>());
  const ask = (js: (id: string) => string, ms = 8000) => new Promise<any>((done) => {
    const id = `a${Date.now()}${Math.floor(Math.random() * 1e6)}`;
    const t = setTimeout(() => { asks.current.delete(id); done(null); }, ms);
    asks.current.set(id, (m) => { clearTimeout(t); asks.current.delete(id); done(m); });
    web.current?.injectJavaScript(js(JSON.stringify(id)));
  });
  // C-261: what SYNC wrote, put into the running game -- true when it is there and play goes on from the same frame;
  // false when it could not be put there safely (the game moved on since its save), and the game starts again instead
  const lived = useRef<{ was: string; now: string; until: number } | null>(null);
  const [liveWhy, setLiveWhy] = useState("");
  const liveWrite = async (was: string, now: string): Promise<boolean> => {
    const before = bytesOf(was), after = bytesOf(now), plan = livePlan(before, after);
    if (!plan) { setLiveWhy("SYNC wrote another slot"); return false; }
    const st = await ask((id) => `window.snapshot(${id}); true;`);
    if (!st?.b64) { setLiveWhy(st?.error ?? "the game gave no snapshot"); return false; }
    const state = bytesOf(st.b64), r = applyPlan(state, plan, { before, after });
    if (!r.ok) { setLiveWhy(r.why); return false; }
    const back = await ask((id) => `window.restore(${id}, ${JSON.stringify(b64Of(state))}, ${JSON.stringify(now)}); true;`);
    if (!back?.ok) { setLiveWhy(back?.error ?? "the game did not take it back"); return false; }
    lived.current = { was, now, until: Date.now() + 20000 };   // and a save from before it, if one comes, is not taken
    setLiveWhy("");
    return true;
  };
  // C-188: back to the game -- if the companion wrote the save meanwhile (a SYNC, a daemon sent or come home), what it
  // wrote goes into the running game (C-261), or where it cannot, the game starts again from it (CONTINUE); otherwise
  // it simply goes on
  const resume = async () => {
    try {
      await mirrorIn(key);                                // C-188: a SYNC the paired companion wrote comes back first
      if (shown.current !== key || !started.current) return;   // C-837: put away meanwhile
      const f = saveFile(key), now = f.exists ? b64Of(f.bytesSync()) : "";
      if (now && now !== given.current) {
        const was = given.current; given.current = now;
        if (!(was && started.current && await liveWrite(was, now))) web.current?.injectJavaScript(`window.putSave(${JSON.stringify(now)}); true;`);
      }
    } catch { /* C-265: whatever failed on the way back, the game still goes on -- it was left paused */ }
    finally { web.current?.injectJavaScript("window.playGame(); true;"); }
  };
  // C-837: what is let go on later (a SYNC's gate) goes on as the game on the page then, never as the one it was set up with
  const goOn = useRef(resume); goOn.current = resume;
  useEffect(() => {
    if (!started.current || reading === wasReading.current) return;
    wasReading.current = reading;
    if (reading) web.current?.injectJavaScript("window.pauseGame(); true;");
    else if (active) resume();
  }, [reading]);
  // C-261: each save the game makes, SYNCed at once -- only the game the companion follows (a SYNC by hand marries it
  // first), and only a save the companion holds: the phone's own, or, paired, the mirror that just took it
  const syncing = useRef(false), again = useRef(false);
  const autoSync = async () => {
    if (!followed(key)) return;                           // C-837: only the followed game is SYNCed
    if (syncing.current) { again.current = true; return; }
    syncing.current = true;
    try {
      const p = await api<{ thisGame: boolean | null }>("/api/profile");
      if (p.thisGame === true && followed(key)) { const r = await api<any>("/api/sync", {}); heardSync(r); onSaved?.(); }
    } catch { /* the companion away, or no save it follows: SYNC by hand says why */ }
    finally { syncing.current = false; if (again.current) { again.current = false; autoSync(); } }
  };
  useEffect(() => {                                       // paused while another tab is shown
    if (!started.current) return;
    if (!active) { web.current?.injectJavaScript("window.pauseGame(); true;"); return; }
    resume();
  }, [active]);
  // C-493: reported to the hub while it plays here -- one id for the run (from PLAY to the title), the heartbeat held
  // while another tab is shown or a book is open, and goodbye on the way back to the title
  useEffect(() => {
    if (!game || !running || !active || reading) { inPlay.current?.r?.stop(false); if (inPlay.current) inPlay.current.r = null; return; }
    if (!inPlay.current) inPlay.current = { id: `${Platform.OS === "web" ? "site" : "app"}-${Date.now().toString(36)}`, r: null };
    if (inPlay.current.r) return;
    const run = inPlay.current;
    run.r = reportInPlay({ id: run.id, source: Platform.OS === "web" ? "site" : "app", edition: game.edition,
      save: () => given.current,
      frame: async () => { const m = await ask((id) => `window.takeFrame(${id}); true;`, 3000); return m?.b64 ? { b64: m.b64, type: m.type ?? "image/png" } : null; },
      onEnd: () => { run.r = null; void toTitle().then(() => setError("GAME MANAGEMENT ended this game on the companion. Its save is kept.  DRAFT")); } });
    return () => { run.r?.stop(false); run.r = null; };
  }, [game?.sha1, running, active, reading]);
  useEffect(() => () => { inPlay.current?.r?.stop(true); }, []);   // the app closing the game: goodbye
  useEffect(() => {                                       // C-189: while it plays, SYNC holds it (game/gate.ts)
    if (!active) return;
    GATE.hold = () => !started.current ? Promise.resolve() : new Promise<void>((done) => {
      const t = setTimeout(() => { handed.current = null; done(); }, paired() ? 8000 : 1500);   // a game that does not answer: the file as it is (paired, its save also crosses to the companion)
      handed.current = () => { clearTimeout(t); handed.current = null; done(); };
      web.current?.injectJavaScript("window.pauseGame(); true;");
    });
    GATE.release = () => { if (started.current) void goOn.current(); };
    return () => { GATE.hold = async () => {}; GATE.release = () => {}; };
  }, [active]);

  const bring = async () => {
    setError("");
    try {
      const g = await makeGame(setStep);
      if (g) { showing(g); setPicking(false); }
    } catch (e) { setError((e as Error).message); } finally { setStep(null); }
  };
  const renew = async () => {
    setError("");
    try {
      if (started.current) await toTitle();                 // its save taken out first
      const g = update?.needs === "ready" ? await updateGame(setStep) : await makeGame(setStep);
      if (g) showing(g);
    } catch (e) { setError((e as Error).message); } finally { setStep(null); }
  };
  const heard = (data: string) => {
    let m: { kind: string; b64?: string; text?: string; why?: string; drawn?: number; ran?: number | null; sound?: string };
    try { m = JSON.parse(data); } catch { return; }
    if (m.kind === "started") {
      started.current = true; setRunning(true);
      (async () => {
        await mirrorIn(key);                              // C-188: what the paired companion wrote while the app was shut
        if (shown.current !== key || !started.current) return;   // C-837: put away meanwhile
        const f = saveFile(key);
        if (f.exists) {
          given.current = b64Of(f.bytesSync()); web.current?.injectJavaScript(`window.putSave(${JSON.stringify(given.current)}); true;`);
          if (paired() && sha1(f.bytesSync()) !== agreed(key)) mirrorOut(given.current, onRefused, key);   // and the device's, to it
        }
        if (!active) web.current?.injectJavaScript("window.pauseGame(); true;");
        if (muted) web.current?.injectJavaScript("window.muteGame(true); true;");
        if (PAD) web.current?.injectJavaScript(`window.useNativePad(); ${PAD_READY ? `window.setOwnPad(${inHand}); ` : ""}window.setTaco(${tacoNow.current}); true;`);   // C-263
        if (__DEV__ && process.env.EXPO_PUBLIC_DAEMONS_TRY_PAD === "1") PAD?.tryVirtual?.(true);   // the Simulator has no controller
      })();
    } else if (m.kind === "save" && m.b64) {
      const u = lived.current;                              // C-261: the save from before a live write, read back: put SYNC's in again
      if (u && m.b64 === u.was && Date.now() < u.until) {
        web.current?.injectJavaScript(`window.putFlash(${JSON.stringify(u.now)}); true;`);
        if (m.why === "leave") handed.current?.();
        return;
      }
      const bytes = bytesOf(m.b64);
      const whole = bytes.length >= 0x10000;                // a whole save, never a blank start
      if (whole) { putSave(bytes, key); given.current = m.b64; onSaved?.(); }   // C-189: read beside the game
      // C-188: to the paired companion's mirror -- and a SYNC waiting on the game's save waits for that too
      (whole ? mirrorOut(m.b64, onRefused, key) : Promise.resolve(false)).then((mirrored) => {
        if (whole && m.why === "saved" && (ALONE || mirrored)) autoSync();   // C-261
      }).finally(() => { if (m.why === "leave") handed.current?.(); });
    } else if ((m.kind === "state" || m.kind === "restored" || m.kind === "frame") && typeof (m as any).id === "string") {
      asks.current.get((m as any).id)?.(m);                // C-261
    } else if (m.kind === "speed" && typeof m.drawn === "number") {
      const p = { drawn: m.drawn, ran: m.ran ?? null, sound: m.sound ?? "" }; setPace(p); devStats(p);
    } else if (m.kind === "error" && m.text) { setError(m.text); devLog("game", m.text); }
    else if (m.kind === "log" && m.text) { devLog("game", m.text); if (/start/i.test(m.text)) setStartWhy((w) => w || m.text!); }
    else if (m.kind === "rescued") devLog("game", "EmulatorJS's start stopped short; the game was shown by hand (C-257)");
  };

  if (!active && !game) return null;
  if (!game || !page) {
    return (
      <YStack display={active ? "flex" : "none"} padding={20} gap={14} maxWidth={720} width="100%" alignSelf="center">
        <Card>
          <Eyebrow>GAME</Eyebrow>
          <Text fontSize={20} fontWeight="700" color="$color12">Play DAEMONS here</Text>
          <Small>{"Give this device your own copy of FireRed or LeafGreen (the .gba file, from Files). DAEMONS is made from it "
            + "here: FireRed becomes CONTENT, LeafGreen becomes CONTEXT. Your file is only read; nothing of it leaves this device."}</Small>
          {step ? <Small color="$color10">{STEPS[step]}</Small> : <Action label="Choose your game" ink={ink} onPress={bring} />}
          {error ? <Small color="$color9">{error}</Small> : null}
          <XStack><Action label="How to play" ink={ink} onPress={() => openHowTo()} /></XStack>{/* C-264 */}
          <Small color="$color8">DRAFT</Small>
        </Card>
        <HowToOverlay playing={false} />
      </YStack>
    );
  }
  if (linking && !playing) return (
    <YStack flex={active ? 1 : undefined} display={active ? "flex" : "none"}>
      <LinkView edition={game.edition} onBack={() => setLinking(false)} />
    </YStack>
  );
  // C-837: every word DRAFT
  const apart = !!placed(), titled = (choices: TitleChoice[], said: string, ask?: string) => (
    <YStack flex={active ? 1 : undefined} display={active ? "flex" : "none"}>
      <GameTitle key={choices[0]?.key} edition={game.edition} choices={choices} said={said} ask={ask} />
      <HowToOverlay playing={false} />
    </YStack>
  );
  if (!playing && asking) return titled([
    ...GAMES.map((g) => ({ key: `ask-${g}`, label: titleOf(g), note: isTesting(g) ? "the DEBUG build" : g === "content" ? "made from FireRed" : "made from LeafGreen", onPick: () => { void answer(g); } })),
  ], placeSaid, asking.said);
  if (!playing && picking) {
    const held = heldGames().map(keyOf), follow = placed()?.follow;
    const rows = GAMES.filter((g) => held.includes(g) || (isTesting(g) && testing && hasOriginal(editionOf(g)))).flatMap((g): TitleChoice[] => {
      const f = saveOf(g), at = f.exists ? savePoint(f.bytesSync()) : null;
      const note = [!held.includes(g) ? "not made yet" : apart ? (at ? `${at.playTime} played${at.place ? `, ${at.place}` : ""}` : "no save yet") : null,
                    g === follow ? "your companion's game" : null, g === keyOf(game) ? "playing here" : null].filter(Boolean).join(" · ");
      const copy = apart && isTesting(g) && held.includes(g) && !f.exists && saveOf(gameId4(editionOf(g))).exists;
      return [{ key: g, label: titleOf(g), note, onPick: () => { void pick(g); } },
              ...(copy ? [{ key: `copy-${g}`, label: "  START FROM A COPY", note: `of ${titleOf(gameId4(editionOf(g)))}'s save; nothing goes back`,
                            onPick: () => { void pick(g, true); } }] : [])];
    });
    return titled([...rows, { key: "add", label: "ADD A ROM", note: "FireRed for CONTENT, LeafGreen for CONTEXT", onPick: () => { if (!step) bring(); } },
                   { key: "back", label: "BACK", onPick: () => { if (!step) setPicking(false); } }], error || (step ? STEPS[step] : ""));
  }
  if (!playing) {
    const choices: TitleChoice[] = [
      { key: "play", label: "PLAY", note: game.testing ? `${game.edition}, the TESTING BUILD, v${game.release}` : `${game.edition}, v${game.release}`, onPick: play },
      { key: "how", label: "HOW TO PLAY", note: "MICRO-START, QUICK-START, the USER MANUAL", onPick: () => openHowTo() },   // C-264 (DRAFT)
      ...(update ? [{ key: "update", label: "UPDATE", note: step ? STEPS[step] : update.needs === "ready" ? `v${update.release} is out -- your save comes with it`
                                                                    : `v${update.release} is out -- choose your FireRed or LeafGreen again`,
                      onPick: () => { if (!step) renew(); } }] : []),
      { key: "games", label: "GAMES", note: apart ? "CONTENT and CONTEXT, each with its own save" : "CONTENT and CONTEXT", onPick: () => setPicking(true) },   // C-837 (DRAFT)
      ...(paired() ? [{ key: "link", label: "LINK CABLE", note: "trade with another player, both games on the companion", onPick: () => setLinking(true) }] : []),   // C-221 (DRAFT)
    ];
    return (
      <YStack flex={active ? 1 : undefined} display={active ? "flex" : "none"}>
        <GameTitle edition={game.edition} choices={choices} said={error || (step ? STEPS[step] : placeSaid)} />
        <HowToOverlay playing={false} />
      </YStack>
    );
  }
  return (
    <YStack flex={active ? 1 : undefined} display={active ? "flex" : "none"} backgroundColor="#0f1115">
      {update ? (
        <XStack padding={10} gap={10} alignItems="center" backgroundColor="$color3">
          <YStack flex={1}><Small>{step ? STEPS[step] : update.needs === "ready"
            ? `A new DAEMONS is out (v${update.release}). Your save comes with it.`
            : `A new DAEMONS is out (v${update.release}). Choose your FireRed or LeafGreen again to make it.`}  DRAFT</Small></YStack>
          {step ? null : <Action label={update.needs === "ready" ? "Update" : "Choose"} ink={ink} onPress={renew} />}
        </XStack>
      ) : null}
      {game.testing ? (                                       /* C-216 (DRAFT) */
        <XStack padding={8} backgroundColor="$color3"><Small>{`TESTING BUILD (v${game.release}): the DEBUG build, with its DEBUG menu.  DRAFT`}</Small></XStack>
      ) : null}
      {two ? (                                                /* C-838 (DRAFT) */
        <YStack padding={10} gap={8} backgroundColor="$color3">
          <Small>{two.apart ? `This device and your companion each have a different adventure in this game. Which one should it hold? The other is kept in the companion's history.  DRAFT`
            : `Two saves of this game don't follow on from each other. Which one should every device go on from? The other is kept in the companion's history.  DRAFT`}</Small>
          <XStack gap={10} flexWrap="wrap">
            <Action label={`This device: ${two.mine.playTime}${two.mine.place ? `, ${two.mine.place}` : ""}`} ink={ink} onPress={() => settle(() => sendMine(key))} />
            <Action label={`Companion: ${two.theirs.playTime}${two.theirs.place ? `, ${two.theirs.place}` : ""}`} ink={ink} onPress={() => settle(() => takeTheirs(key))} />
          </XStack>
          {twoSaid ? <Small>{twoSaid}</Small> : null}
        </YStack>
      ) : null}
      {refused ? (                                            /* C-215 (DRAFT) */
        <XStack padding={8} gap={10} alignItems="center" backgroundColor="$color3">
          <YStack flex={1}><Small>{`This game isn't the one the companion follows (${refused.why}), so it isn't mirrored. Keep it on the companion as a save of its own?  DRAFT`}</Small></YStack>
          <Action label="Keep it" ink={ink} onPress={keepIt} />
          <Action label="Not now" ink={ink} onPress={() => setRefused(null)} />
        </XStack>
      ) : keptSaid ? (
        <XStack padding={8} backgroundColor="$color3" onPress={() => setKeptSaid("")}><Small>{`${keptSaid}  DRAFT`}</Small></XStack>
      ) : null}
      {/* C-259, C-258 (DRAFT); C-696: a handheld has them in its menu, and the game its whole screen */}
      {inHand ? null : <XStack paddingHorizontal={8} paddingVertical={4} gap={10} alignItems="center">
        <YStack role="button" cursor="pointer" paddingHorizontal={10} paddingVertical={4} borderRadius={3} borderWidth={1} borderColor="#3a3f4a"
                onPress={toTitle} aria-label="back to the title">
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="#c9ccd3">‹ TITLE</Text>
        </YStack>
        <YStack role="button" cursor="pointer" paddingHorizontal={10} paddingVertical={4} borderRadius={3} borderWidth={1}
                borderColor={taco ? "#c9ccd3" : "#3a3f4a"} onPress={() => setTaco((t) => !t)}
                aria-label={taco ? "the screen's own controls" : "play with a controller"}>{/* C-263 (DRAFT) */}
          <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="#c9ccd3">
            {taco ? "ON-SCREEN CONTROLS" : held.length ? `CONTROLLER · ${held[0].toUpperCase()}` : "CONTROLLER"}
          </Text>
        </YStack>
        {lowPower ? <Text flex={1} fontSize={12} color="#f2c14e">Low Power Mode is on: the game may run slower. DRAFT</Text> : null}
      </XStack>}
      <WebView key={game.sha1} ref={web} source={{ uri: page }} originWhitelist={["*"]} style={{ flex: 1, backgroundColor: "#0f1115" }}
               allowingReadAccessToURL={gameDir().uri} allowFileAccess allowFileAccessFromFileURLs
               allowUniversalAccessFromFileURLs allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
               scrollEnabled={false} bounces={false} onMessage={(e) => heard(e.nativeEvent.data)}
               applicationNameForUserAgent={Platform.OS === "ios" ? "Version/18.0 Mobile/15E148 Safari/604.1" : undefined} />
      {pace && active && dev.on ? (
        <Small color={pace.ran !== null && pace.ran < 55 ? "$color9" : "$color8"}>
          {`${pace.ran ?? "?"} game frames a second · ${pace.drawn} drawn · sound ${pace.sound || "none"}`
            + (!lowPower && pace.drawn > 0 && pace.drawn <= 35 ? " -- the screen is held at 30" : "")}
        </Small>) : null}
      {error ? <Small color="$color9">{error}</Small> : null}
      {startWhy && dev.on ? <Small color="$color8">{`EmulatorJS, starting: ${startWhy}`}</Small> : null}
      <HowToOverlay playing toTitle={toTitle} />
      {liveWhy ? <Small color="$color8">{`SYNC started the game again from its save: ${liveWhy}  DRAFT`}</Small> : null}
    </YStack>
  );
}
