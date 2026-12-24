// C-330: THE ENGINE ROOM -- the hub's admin moved out of the app into one web app the hub serves at /admin/ (the user,
// 2026-11-11: hub-wide controls out, each old place a link to it; each player's own things stay here). Every word DRAFT.
// The user, 2026-11-14: "make it so engine room will work over tailscale even if I am not in my home network" -- on the
// phone it opens inside the app, at the hub's home address when that answers, else at its name on the tailnet (GET
// /api/hub's `tailnet`, kept for when the hub is out of reach); the page is handed this phone's own paired key before
// it loads, so it never asks to be paired at the hub's button. Never through the relay: the hub refuses it there.
import { useState } from "react";
import { Linking, Platform } from "react-native";
import { Modal } from "../pad/native";
import { WebView } from "react-native-webview";
import { Text, XStack, YStack } from "../pad/controls";
import { ALONE, KEPT, SERVER, TOKEN, api, isAway } from "../../platform/net";
import { Action, Small } from "./ui";

// the page in THE ENGINE ROOM, on the hub this app talks to: hub, mind, house, voices, devices, exchange, commons, saves
export const engineRoomUrl = (page: string, base = SERVER) => `${base.replace(/\/+$/, "")}/admin/#${page}`;

// whether THE ENGINE ROOM answers at an address, in a moment
function answers(base: string, ms = 2500): Promise<boolean> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  return fetch(`${base.replace(/\/+$/, "")}/admin/`, { method: "HEAD", signal: c.signal }).then((r) => r.ok).catch(() => false).finally(() => clearTimeout(t));
}
// home first while at home; the tailnet when away, or when home does not answer
export async function engineRoomBase(): Promise<string | null> {   // C-739: the site pane's too
  const home = SERVER.replace(/\/+$/, "");
  if (!isAway() && await answers(home)) return home;
  let tail: string | null = null;
  try { tail = (await api<{ tailnet?: string | null }>("/api/hub")).tailnet ?? null; }
  catch { tail = (KEPT.paths["/api/hub"] as { tailnet?: string | null } | undefined)?.tailnet ?? null; }
  if (tail && await answers(tail)) return tail;
  if (isAway() && await answers(home)) return home;
  return null;
}

export function EngineRoom({ page, what, ink }: { page: string; what: string; ink: string }) {
  if (ALONE) return <Small color="$color10">{`${what} THE ENGINE ROOM is the hub's, and this phone is on its own.`}</Small>;
  return <HubPage url={(base) => engineRoomUrl(page, base)} keyName="engine-room.key" label="Open THE ENGINE ROOM ›" ink={ink}
                  said={`${what} It is kept in THE ENGINE ROOM, the hub's admin, at home and on the tailnet.`} />;
}
// C-648: THE HOARD's own site, the household's gallery (the hub's /hoard/), opened the same way -- this phone's key handed in
export const hoardSiteUrl = (base = SERVER) => `${base.replace(/\/+$/, "")}/hoard/`;
export function HoardSite({ ink }: { ink: string }) {
  if (ALONE) return null;
  return <HubPage url={hoardSiteUrl} keyName="hoard.key" label="Open THE HOARD's gallery ›" ink={ink}
                  said="The same HOARD as a gallery, which also opens in any browser: at home, on the tailnet, or by its own name with a passkey." />;   // DRAFT
}

function HubPage({ url, keyName, label, said, ink }: { url: (base?: string) => string; keyName: string; label: string; said: string; ink: string }) {
  const [open, setOpen] = useState<string | null>(null), [why, setWhy] = useState("");
  if (ALONE) return <Small color="$color10">{`${said} It is the hub's, and this phone is on its own.`}</Small>;
  const go = async () => {
    if (Platform.OS === "web") { Linking.openURL(url()).catch(() => {}); return; }
    setWhy("");
    const base = await engineRoomBase();
    if (base) setOpen(url(base));
    else setWhy("The hub did not answer at home or on the tailnet. Away from home, turn on Tailscale on this phone.");   // DRAFT
  };
  const hand = `try { localStorage.setItem(${JSON.stringify(keyName)}, ${JSON.stringify(TOKEN ?? "")}); } catch (e) {} true;`;
  return (
    <YStack gap={4} marginTop={6}>
      <Small color="$color10">{said}</Small>
      <Action label={label} ink={ink} onPress={go} />
      {why ? <Small color="$color8">{why}</Small> : null}
      {open ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(null)}>
          <YStack flex={1} backgroundColor="#0f1115">
            <XStack paddingHorizontal={14} paddingVertical={10} justifyContent="space-between" alignItems="center">
              <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="#8b90a0">{open.replace(/\/(admin|hoard)\/.*$/, "")}</Text>
              <Text role="button" aria-label="close" fontFamily="$mono" fontSize={12} letterSpacing={1} color="#c9ccd3"
                    onPress={() => setOpen(null)}>DONE</Text>
            </XStack>
            <WebView source={{ uri: open }} injectedJavaScriptBeforeContentLoaded={hand} originWhitelist={["*"]}
                     style={{ flex: 1, backgroundColor: "#0f1115" }} />
          </YStack>
        </Modal>
      ) : null}
    </YStack>
  );
}
