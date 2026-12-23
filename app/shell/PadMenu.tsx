// C-696: the buttons of the whole app on a handheld -- L and R turn the tabs, R2 swaps the game and the companion, and
// START (or L2, in the game too, where START is the game's own) opens this menu. DRAFT, every word.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BackHandler, Platform, View } from "react-native";
import PAD from "../modules/daemons-pad";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { gameShown, onGameShown, toGameTitle } from "../shared/pad/game";
import { setRingColour } from "../shared/pad/join";
import { LAYER, type Key } from "../shared/pad/layer";
import { PAD_READY, useHandheld } from "../state/padmode";
import type { TABS } from "../state/types";

type Tab = (typeof TABS)[number];
const KEYS: Record<string, Key> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a", Escape: "b",
                                    "[": "l", "]": "r", "\\": "start", "=": "r2" };   // the site with ?handheld=1

/** Hears the buttons for the whole app; gives back whether the menu is open. Does nothing where there are none. */
export function useButtons({ width, height, colour, ready = true }: { width: number; height: number; colour: string; ready?: boolean }) {
  const on = useHandheld();
  LAYER.window = () => ({ width, height });
  if (PAD_READY) setRingColour(colour);
  useEffect(() => {
    if (!PAD_READY || !on || !ready) return;
    if (Platform.OS === "web") {
      const hear = (down: boolean) => (e: KeyboardEvent) => {
        const k = KEYS[e.key];
        if (!k || (LAYER.typing && k !== "b") || (down && e.repeat)) { if (k && !LAYER.typing) e.preventDefault(); return; }
        e.preventDefault(); e.stopPropagation();
        LAYER.key(k, down);
      };
      const d = hear(true), u = hear(false), t = () => LAYER.touched();
      window.addEventListener("keydown", d, true); window.addEventListener("keyup", u, true); window.addEventListener("pointerdown", t, true);
      return () => { window.removeEventListener("keydown", d, true); window.removeEventListener("keyup", u, true); window.removeEventListener("pointerdown", t, true); };
    }
    const a = PAD?.addListener("onNav", (e) => LAYER.key(e.k as Key, !!e.v));
    const b = PAD?.addListener("onStick", (e) => LAYER.stick(e.y));
    PAD?.fullScreen?.(true);
    return () => { a?.remove(); b?.remove(); PAD?.fullScreen?.(false); };
  }, [on, ready]);
  // the first screen is up, so there is a window to hear: the module may have started before there was one
  useEffect(() => { if (Platform.OS === "android") PAD?.listenToWindows?.(); }, []);
  // Android's own BACK, a swipe or a key: what B does, and in the game the menu; at a tab's top it leaves the app, as ever
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const s = BackHandler.addEventListener("hardwareBackPress", () => {
      if (LAYER.gaming()) { LAYER.app.menu?.(); return true; }
      return LAYER.back();
    });
    return () => s.remove();
  }, []);
}

/** A finger anywhere puts the ring away (a page's root). */
export const fingers = PAD_READY && Platform.OS !== "web" ? { onTouchStart: () => LAYER.touched() } : {};

/** What the buttons do to the shell, and the menu's state. */
export function useShellButtons({ tab, tabs, pickTab }: { tab: Tab; tabs: readonly Tab[]; pickTab: (t: Tab) => void }) {
  const [menu, setMenu] = useState(false);
  const shown = useSyncExternalStore(onGameShown, gameShown, gameShown);
  const before = useRef<Tab>("today");
  if (tab !== "game") before.current = tab;
  const swap = () => { if (tabs.includes("game")) { setMenu(false); pickTab(tab === "game" ? before.current : "game"); } };
  LAYER.app = {
    tab: (by) => { const at = tabs.indexOf(tab); pickTab(tabs[((at < 0 ? 0 : at + by) + tabs.length) % tabs.length]); },
    menu: () => setMenu((m) => !m),
    swap,
    game: () => tab === "game" && shown && !menu,
  };
  useEffect(() => { LAYER.turned(); }, [tab]);
  return { menu, close: () => setMenu(false), swap, playing: tab === "game" && shown };
}

export function PadMenu({ playing, hasGame, colour, close, swap, settings, howTo }: { playing: boolean; hasGame: boolean; colour: string; close: () => void; swap: () => void; settings: () => void; howTo: () => void }) {
  const then = (f: () => void) => () => { close(); f(); };
  const rows: [string, string, () => void][] = playing
    ? [["BACK TO THE GAME", "", close], ["THE COMPANION", "R2", then(swap)], ["THE GAME'S TITLE", "the save is kept", then(() => { void toGameTitle(); })],
       ["HOW TO PLAY", "", then(howTo)], ["SETTINGS", "", then(settings)]]
    : [...(hasGame ? [["THE GAME", "R2", then(swap)] as [string, string, () => void]] : []), ["SETTINGS", "", then(settings)], ["HOW TO PLAY", "", then(howTo)], ["CLOSE", "B", close]];
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 960 }}>
      <YStack flex={1} alignItems="center" justifyContent="center" padding={16} backgroundColor="rgba(8,10,14,0.66)" onPress={close} role="dialog" aria-label="the menu">
        <YStack width="100%" maxWidth={380} borderRadius={12} borderWidth={2} borderColor={colour} backgroundColor="#14171e" padding={12} gap={6}
                onPress={(e: any) => e?.stopPropagation?.()}>
          {rows.map(([label, note, go]) => (
            <XStack key={label} role="button" aria-label={label} onPress={go} alignItems="center" paddingVertical={9} paddingHorizontal={14} borderRadius={7} backgroundColor="#1d2230">
              <Text flex={1} fontFamily="$mono" fontSize={14} letterSpacing={1.5} color="#eef0f5">{label}</Text>
              {note ? <Text fontFamily="$mono" fontSize={11} color="#8b90a0">{note}</Text> : null}
            </XStack>
          ))}
          <Text fontFamily="$mono" fontSize={10} color="#8b90a0" textAlign="center" marginTop={2}>A press · B back · L R tabs · R2 swap · DRAFT</Text>
        </YStack>
      </YStack>
    </View>
  );
}
