// C-739 (the user, 2026-12-04): a site opened from the widget, "near full screen pane so it feels like its own app" -- a
// thin header (HOME at the far left, the site's icon and name, ✕ at the far right) over the site itself. HOME goes to the
// tab WIDGET SETTINGS names (TODAY unless chosen) and closes the site; ✕ puts the app away, as the phone's home button
// does, and leaves the widget showing its SITES, so another site is a tap away (platform/widget.ts keepSitesOnce). The
// hub's sites (THE ENGINE ROOM, THE HOARD) are reached as engineRoom.tsx reaches them: home first, else the tailnet, and
// this phone's key handed to the page before it loads. Every word DRAFT.
import { useEffect, useState } from "react";
import { Image, Platform, View } from "react-native";
import { Modal, Pressable } from "../pad/native";
import { WebView } from "react-native-webview";
import { useWebPad } from "../pad/web";
import { Text, XStack, YStack } from "../pad/controls";
import type { SiteId } from "../../../server/src/shared/places";
import { SITES, tabOf } from "../../state/places";
import { closeSite, onSite, siteAsked } from "../../state/siteOpen";   // C-752
import { widgetConfig } from "../../state/widgetConfig";
import { ALONE, ON_PHONE, TOKEN, WIDGET } from "../../platform/net";
import { jingle } from "../../sound/jingles";
import HIDE from "../../modules/daemons-hide";
import { engineRoomBase } from "./engineRoom";
import type { TABS } from "../../state/types";

type Where = { uri: string; inject?: string } | { why: string } | null;
async function whereIs(s: SiteId): Promise<Where> {
  const site = SITES[s];
  if (site.url) return { uri: site.url };
  if (ALONE) return { why: `${site.name} is the hub's, and this phone is on its own.` };
  const base = await engineRoomBase();
  if (!base) return { why: "The hub did not answer at home or on the tailnet. Away from home, turn on Tailscale on this phone." };
  const inject = site.keyName ? `try { localStorage.setItem(${JSON.stringify(site.keyName)}, ${JSON.stringify(TOKEN ?? "")}); } catch (e) {} true;` : undefined;
  return { uri: `${base.replace(/\/+$/, "")}${site.hub}`, inject };
}

export function SitePane({ setTab }: { setTab: (t: (typeof TABS)[number]) => void }) {
  const [site, setSite] = useState<SiteId | null>(siteAsked());
  const [where, setWhere] = useState<Where>(null);
  useEffect(() => onSite(setSite), []);
  useEffect(() => {
    setWhere(null);
    if (!site) return;
    let on = true;
    whereIs(site).then((w) => { if (on) setWhere(w); });
    return () => { on = false; };
  }, [site]);
  const pad = useWebPad();                         // C-696
  if (!site || !ON_PHONE) return null;
  const s = SITES[site];
  const home = () => { jingle("home"); const t = tabOf(widgetConfig().home); if (t) setTab(t); closeSite(); };
  const away = () => {
    jingle("close");
    WIDGET?.keepSitesOnce();                       // back on the Home Screen, the widget still shows SITES
    if (HIDE) HIDE.hide(); else closeSite();       // an older build without the module: just close it
  };
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={home} statusBarTranslucent>
      <YStack flex={1} backgroundColor="#0f1115" paddingTop={Platform.OS === "ios" ? 50 : 24}>
        <XStack height={40} paddingHorizontal={10} alignItems="center" gap={10} borderBottomWidth={1} borderBottomColor="#23262f">
          <Pressable onPress={home} accessibilityRole="button" accessibilityLabel="home" hitSlop={10}>
            <Text fontSize={20} color="#c9ccd3">⌂</Text>
          </Pressable>
          <XStack flex={1} alignItems="center" gap={8}>
            <Image source={s.icon} style={{ width: 22, height: 22 }} resizeMode="contain" />
            <Text fontFamily="$mono" fontSize={12} letterSpacing={1.5} color="#e6e8ee" numberOfLines={1}>{s.name}</Text>
          </XStack>
          <Pressable onPress={away} accessibilityRole="button" accessibilityLabel="close" hitSlop={10}>
            <Text fontSize={18} color="#c9ccd3">✕</Text>
          </Pressable>
        </XStack>
        {where && "uri" in where ? (
          <View {...pad.frame} style={{ flex: 1 }}><WebView key={where.uri} {...pad.web} source={{ uri: where.uri }} injectedJavaScriptBeforeContentLoaded={where.inject}
                   originWhitelist={["*"]} allowsBackForwardNavigationGestures style={{ flex: 1, backgroundColor: "#0f1115" }} /></View>
        ) : (
          <YStack flex={1} alignItems="center" justifyContent="center" padding={24}>
            <Text fontFamily="$mono" fontSize={12} letterSpacing={1} color="#8b90a0" textAlign="center">
              {where && "why" in where ? where.why : `Opening ${s.name}…`}
            </Text>
          </YStack>
        )}
      </YStack>
    </Modal>
  );
}
