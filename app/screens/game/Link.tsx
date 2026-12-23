// C-221: THE LINK CABLE (DRAFT) -- from the GAME tab's title, this phone's seat at the two linked games the hub runs
// (seer/linkhost/, mGBA's lockstep cable): its screen and its buttons, the hub's own page (/link/) in a web view, handed
// the seat and this phone's key before it loads. At home and on the tailnet only, as the hub's link is. Every word DRAFT.
import { useEffect, useRef, useState } from "react";
import { WebView } from "react-native-webview";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import PAD from "../../modules/daemons-pad";   // C-696
import { sayGame } from "../../shared/pad/game";
import { LAYER } from "../../shared/pad/layer";
import { useHandheld } from "../../state/padmode";
import { ALONE, isAway, homeBase, TOKEN } from "../../platform/net";
import { Small } from "../../shared/ui/ui";

const SEATS = [{ seat: 0, edition: "CONTENT" }, { seat: 1, edition: "CONTEXT" }] as const;

// C-696: the hub's page plays from a keyboard, by these keys: the GBA's buttons as onButton numbers them
const KEY: Record<number, string> = { 8: "x", 0: "z", 2: "Shift", 3: "Enter", 4: "ArrowUp", 5: "ArrowDown", 6: "ArrowLeft", 7: "ArrowRight", 10: "a", 11: "s" };

export function LinkView({ edition, onBack }: { edition: string; onBack: () => void }) {
  const [seat, setSeat] = useState<number>(edition === "CONTEXT" ? 1 : 0);
  const can = !ALONE && !!TOKEN && !isAway();
  const hand = `window.LINK = ${JSON.stringify({ seat, token: TOKEN, edition: SEATS[seat].edition })}; true;`;
  // C-696: on a handheld PLAY gives the buttons to the game; its menu (L2) has the way back to this bar
  const inHand = useHandheld(), web = useRef<WebView>(null), [sat, sit] = useState(false);
  useEffect(() => {
    if (!inHand) return;
    sayGame(sat && can, async () => sit(false));
    const s = PAD?.addListener("onButton", (e) => {
      if (KEY[e.b] && (!e.v || LAYER.gaming())) web.current?.injectJavaScript(`dispatchEvent(new KeyboardEvent("${e.v ? "keydown" : "keyup"}", { key: "${KEY[e.b]}", bubbles: true })); true;`);
    });
    return () => { s?.remove(); sayGame(false, null); };
  }, [inHand, sat, can]);
  const chip = (label: string, on: boolean, onPress: () => void, aria: string) => (
    <YStack key={label} role="button" cursor="pointer" paddingHorizontal={10} paddingVertical={4} borderRadius={3} borderWidth={1}
            borderColor={on ? "#c9ccd3" : "#3a3f4a"} onPress={onPress} aria-label={aria}>
      <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="#c9ccd3">{label}</Text>
    </YStack>
  );
  return (
    <YStack flex={1} backgroundColor="#0f1115">
      <XStack paddingHorizontal={8} paddingVertical={4} gap={10} alignItems="center">
        {chip("‹ TITLE", false, onBack, "back to the title")}
        {SEATS.map((s) => chip(`PLAYER ${s.seat + 1} · ${s.edition}`, seat === s.seat, () => setSeat(s.seat), `sit at player ${s.seat + 1}`))}
        {inHand && can && !sat ? chip("PLAY", true, () => sit(true), "play") : null}
      </XStack>
      {can ? (
        <WebView key={seat} ref={web} source={{ uri: `${homeBase()}/link/` }} injectedJavaScriptBeforeContentLoaded={hand}
                 originWhitelist={["*"]} style={{ flex: 1, backgroundColor: "#0f1115" }}
                 scrollEnabled={false} bounces={false} />
      ) : (
        <YStack padding={20}><Small color="$color8">
          {"THE LINK CABLE is the companion's: it runs both games, and each phone plays its own. Pair this phone with the "
            + "companion, at home or on the tailnet, to sit at it.  DRAFT"}
        </Small></YStack>
      )}
    </YStack>
  );
}
