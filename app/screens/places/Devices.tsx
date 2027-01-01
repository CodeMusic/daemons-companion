// YOUR DEVICES: each one, what it carries and how it is linked. (C-753: out of Places.tsx.)
import { useEffect, useState } from "react";
import { Input, Text, XStack, YStack } from "../../shared/pad/controls";
import { KIND_NAMES } from "../../state/data";
import { DeviceSprite, lookFor, makerOf, MAKERS } from "../../art/deviceSprites";
import { remember, remembered } from "../../platform/remember";
import { ALONE, api, HANDHELD, HandheldNow, isAway, OFFLINE, redrawWidgetNow, WIDGET } from "../../platform/net";
import { Brand, Carried, DeviceRow, Link, type Yours } from "../../state/types";
import { Action, Card, Choice, Eyebrow, Pending, Result, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { HubCard } from "./Hub";   // C-190; C-211
import { DeviceSettingsCard } from "./DeviceSettings";
import { OwnSettingsCard } from "./OwnSettings";

// C-217 (the user, 2026-10-28: "the order of listed devices should place the last used ones at the top ... maybe with a
// sort order option"): LAST USED (here now first, then the most recently heard), BY MAKER (as before, each maker's newest
// first) or NAME -- remembered on this phone or browser
type Order = "recent" | "maker" | "name";
const ORDER_KEY = "devices-order";
async function loadOrder(): Promise<Order> {
  const v = await remembered(ORDER_KEY);
  return v === "maker" || v === "name" ? v : "recent";
}
const saveOrder = (o: Order) => remember(ORDER_KEY, o);
// the user, 2026-11-16: four rows read "This phone's widget" -- only the asker's own is; another is named for its phone
export const nameOf = (d: DeviceRow) => d.kind === "iphone-widget" && d.mine === false
  ? (d.owner ? `${d.owner}'s widget` : "Another phone's widget")   // DRAFT
  : lookFor(d.kind)?.name ?? KIND_NAMES[d.kind] ?? d.kind;
// C-344: the devices here keep the order they were first seen in -- lastSeen moves with every heartbeat and re-sorted them
// under the finger on each poll (C-115 found the same on the server); those away, the most recently seen first
const firstSeen = (d: DeviceRow) => Date.parse(d.firstSeen ?? "") || 0;
const lastUsed = (a: DeviceRow, b: DeviceRow) => Number(b.here) - Number(a.here)
  || (a.here ? firstSeen(a) - firstSeen(b) : Date.parse(b.lastSeen) - Date.parse(a.lastSeen)) || a.id.localeCompare(b.id);
function grouped(ds: DeviceRow[], order: Order): { maker: string | null; ds: DeviceRow[] }[] {
  if (order === "maker") return MAKERS.map((maker) => ({ maker, ds: ds.filter((d) => makerOf(d.kind) === maker).sort(lastUsed) })).filter((g) => g.ds.length);
  return [{ maker: null, ds: [...ds].sort(order === "name" ? (a, b) => nameOf(a).localeCompare(nameOf(b)) || lastUsed(a, b) : lastUsed) }];
}

// C-344: the last link and brands heard, for this run of the app -- PLACES opened again is drawn at once, at its height
const SEEN: { link: Link | null; brands: Brand[] } = { link: null, brands: [] };
export function DeviceScreen({ ink }: { ink: string }) {
  const [mine, setMine] = useState<string | null>(null);   // C-160: the device whose own settings are open
  const [order, setOrder] = useState<Order>("recent");     // C-217
  useEffect(() => { loadOrder().then(setOrder); }, []);
  const [link, setLink] = useState<Link | null>(SEEN.link);   // C-344: drawn at once from the last answer
  const [error, setError] = useState("");
  const [ran, setRan] = useState<number | null>(null);
  const [ssid, setSsid] = useState(""), [pass, setPass] = useState(""), [wifiSent, setWifiSent] = useState<number | null>(null);
  const [brands, setBrands] = useState<Brand[]>(SEEN.brands), [brand, setBrand] = useState<string>(""), [at, setAt] = useState(0);
  const [tried, setTried] = useState<number | null>(null), [kept, setKept] = useState<number | null>(null);
  const [managed, setManaged] = useState<number | null>(null), [forgot, setForgot] = useState<number | null>(null);
  const [shared] = useApi<{ rev: number; remotes: string[] }>("/api/remotes");   // C-165: every device's remotes, by name
  const [renaming, setRenaming] = useState<number | null>(null), [newName, setNewName] = useState("");   // C-59
  useEffect(() => {
    // While this tab is open: every 1.5 s at home. Away, every 15 s, and never a second ask while one is out -- each is a
    // run of the relay, and a companion that cannot be reached holds each for the relay's whole minute (2026-10-08: 624
    // runs in a day, all failing). While the companion is away altogether, what was kept is shown and nothing is asked.
    let busy = false, last = 0, shown = "";
    const poll = () => {
      if (busy || OFFLINE && Date.now() - last < 60000 || isAway() && Date.now() - last < 15000) return;
      busy = true; last = Date.now();
      // only when something changed: a redraw for nothing re-made every row under the finger (the user, 2026-10-11)
      api<Link>("/api/device/link").then((l) => {
        const now = JSON.stringify(l);
        if (now !== shown) { shown = now; SEEN.link = l; setLink(l); }
        setError("");
      }).catch((e) => setError(e.message))
        .finally(() => { busy = false; });
    };
    poll();
    const t = setInterval(poll, 1500);
    api<Brand[]>("/api/ir/brands").then((b) => { SEEN.brands = b; setBrands(b); }).catch(() => {});
    return () => clearInterval(t);
  }, []);
  // a poll that failed keeps what was shown, with a word -- the whole tab swapped for the error and back was the flicker
  // C-344: until the first answer, the cards it will show hold their places (HubCard where it will stay, so it is not
  // asked again), rather than one line of "Loading…" that the whole page then grows out of
  if (!link) return error ? <Small>{error}</Small> : (
    <YStack gap={14}>
      {null}
      <HubCard ink={ink} />
      {HANDHELD && !ALONE ? <HandheldCard ink={ink} /> : null}
      <Pending title="THE HANDHELD" height={[132, 112]} />
      <DeviceSettingsCard ink={ink} />
      <Pending title="EVERY DEVICE'S REMOTES" height={[402, 253]} />
      <Pending title="EVERY DEVICE'S NETWORKS" height={[547, 303]} />
    </YStack>
  );
  const run = async (routine: string) => setRan((await api<{ id: number }>("/api/device/run", { routine })).id);
  // C-51: a brand's remote -- try its POWER, and keep the whole remote (its volume buttons come with it)
  const sets = brands.find((b) => b.brand === brand)?.sets ?? [];
  const set = sets[at];
  const tryPower = async () => setTried((await api<{ id: number }>("/api/device/ir",
    { protocol: set.protocol, code: set.power, bits: set.bits, repeat: set.repeat, label: `${set.label} POWER` })).id);
  const keepRemote = async () => setKept((await api<{ id: number }>("/api/device/remote", { op: "add", brand, label: set.label })).id);
  const manage = async (op: "activate" | "remove", index: number) =>
    setManaged((await api<{ id: number }>("/api/device/remote", { op, index })).id);
  const rename = async (index: number) => {   // C-59: the user's own name for a remote
    setManaged((await api<{ id: number }>("/api/device/remote", { op: "rename", index, name: newName })).id);
    setRenaming(null);
  };
  // C-93: added to the list every device shares -- each learns it the next time it is in touch
  const sendWifi = async () => { await api("/api/networks", { ssid, password: pass }); setSsid(""); setPass(""); setWifiSent(-1); };
  return (
    <YStack gap={14}>
      {error ? <Small color="$color10">{`Not updated just now: ${error}`}</Small> : null}
      <HubCard ink={ink} onOpenDevice={setMine} />
      {HANDHELD && !ALONE ? <HandheldCard ink={ink} /> : null}
      {ALONE ? null : (   /* C-111: a handheld links to a companion on a computer */
      <Card borderLeftWidth={6} borderLeftColor={link.linked ? "$color9" : "$color5"}>
        <Eyebrow>THE HANDHELD</Eyebrow>
        <Text fontSize={20} fontWeight="600" color="$color12">
          {link.linked ? `Linked, by ${link.via === "usb" ? "its cable" : link.via === "phone" ? "a phone (Bluetooth)" : "Wi-Fi"}` : "Not linked"}
        </Text>
        <Small>{link.linked ? link.firmware
          : "Plug it in and run ./linkCompanion.sh, or let it join your Wi-Fi (below)."}</Small>
        {link.battery ? <Small color={link.battery.percent <= 15 && !link.battery.usb ? "$red10" : undefined}>
          {`Battery ${link.battery.percent}%${link.battery.charging ? ", charging" : link.battery.full ? ", full" : link.battery.usb ? ", plugged in" : ""}`}
          {` (as of ${new Date(link.battery.at).toLocaleTimeString()})`}</Small> : null}
      </Card>
      )}

      {link.devices && link.devices.length ? (                // C-80: every device the companion has heard, by its own name
        <Card>
          <Eyebrow>YOUR DEVICES</Eyebrow>
          {/* C-80: a daemon in each -- SEND them in the game, SYNC, then choose here which device carries which (DRAFT) */}
          <Small>{(link.away ?? []).length > 1 || link.devices.length > 1
            ? "Each device hosts a daemon of its own. SEND them from the party in the game, SYNC, and choose here which goes where."
            : "SEND a daemon from the party in the game and SYNC: it goes to your device."}</Small>
          {/* C-100 (DRAFT) */}
          {WIDGET ? <Small>{"Your phone can host one too: add the DAEMONS widget to your home screen, and it appears here as This phone's widget."}</Small> : null}
          {/* C-130: under each maker's name, and a picture of each device beside it */}
          {link.devices.length > 1 ? (                            /* C-217 (DRAFT) */
            <YStack marginTop={8}><Choice<Order> value={order} options={[["recent", "Last used"], ["maker", "By maker"], ["name", "Name"]]}
                                       onPick={(o) => { setOrder(o); saveOrder(o); }} ink={ink} /></YStack>) : null}
          {grouped(link.devices, order).map((g) => (
          <YStack key={g.maker ?? "all"} marginTop={10}>
          {g.maker ? <Text fontFamily="$mono" fontSize={12} letterSpacing={2} color="$color10" borderBottomWidth={1} borderColor="$color6"
                paddingBottom={2}>{g.maker.toUpperCase()}</Text> : null}
          {g.ds.map((d) => (
            <XStack key={d.id} gap={12} marginTop={8} alignItems="flex-start">
            <DeviceSprite kind={d.kind} size={52} dim={!d.here} />
            <YStack gap={4} flex={1}>
              <XStack justifyContent="space-between" alignItems="baseline" gap={8} cursor="pointer" role="button"
                      onPress={() => setMine(mine === d.id ? null : d.id)}>
                <Text fontSize={15} fontWeight="600" color={d.here ? "$color12" : "$color10"}>
                  {`${nameOf(d)}${d.here ? "" : " (away)"}`}</Text>
                <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color9">{mine === d.id ? "CLOSE" : "ITS SETTINGS ›"}</Text>
              </XStack>
              <Small>{[d.here ? `here, by ${d.via === "usb" ? "its cable" : d.via === "phone" ? "the phone"
                                           : d.via === "relay" ? "its own Wi-Fi, away" : "Wi-Fi"}`
                                : `last heard ${new Date(d.lastSeen).toLocaleString()}`,
                       d.battery ? `battery ${d.battery.percent}%${d.battery.charging ? ", charging" : ""}` : null,
                       d.firmware ? `firmware ${d.firmware}` : null,                               // C-91
                       d.id].filter(Boolean).join(" · ")}</Small>
              <Text fontSize={14} color="$color12">
                {d.daemon ? `Hosts ${d.daemon.nickname || d.daemon.name}, Lv. ${d.daemon.level}` : "Hosts no daemon"}</Text>
              {d.kind === "iphone-widget" ? (
                <>
                  <Small>{d.mine === false ? "It shows the daemon its phone's app shows." : "It shows the daemon this app shows. Choose it on the DAEMON screen."} DRAFT</Small>
                  {d.mine !== false && WIDGET?.widgetSoundReport() ? (   /* C-585: why a press was silent */
                    <Small>{`Its last sound: ${WIDGET.widgetSoundReport()}`} DRAFT</Small>) : null}
                </>
              ) : (link.away ?? []).length ? (   /* C-416: a widget follows its phone's app; no pick of its own */
                <Choice<number | null> value={d.daemon?.personality ?? null}
                  options={[...(link.away ?? []).map((a): [number | null, string] => [a.personality, a.nickname || a.name]), [null, "None"]]}
                  onPick={async (personality) => {
                    const v = await api<{ devices: DeviceRow[]; away: Carried[]; yours?: Yours | null }>("/api/devices/carry", { id: d.id, personality });
                    setLink((l) => l && { ...l, devices: v.devices, away: v.away, yours: v.yours });
                    redrawWidgetNow();                                               // C-100
                  }} ink={ink} />
              ) : null}
              {mine === d.id ? <OwnSettingsCard id={d.id} ink={ink} daemon={d.daemon} firmware={d.firmware} /> : null}
            </YStack>
            </XStack>
          ))}
          </YStack>
          ))}
          {/* C-470: who answers when nothing names a device -- the site in a browser, MENTIONS, a walk (DRAFT) */}
          {(link.away ?? []).length > 1 ? (
            <YStack gap={4} marginTop={14} borderTopWidth={1} borderColor="$color6" paddingTop={10}>
              <Eyebrow>YOUR DAEMON</Eyebrow>
              <Small>{`When nothing names a device -- this site in a browser, MENTIONS FROM YOUR DAEMON, a walk -- ${
                link.yours ? `${link.yours.nickname || link.yours.name} answers` : "your daemon answers"}${
                link.yours?.by === "recent" ? ", the one in the device you used last" : link.yours?.by === "first" ? ", the first one away" : ""}. DRAFT`}</Small>
              <Choice<number | null> value={link.yours?.by === "named" ? link.yours.personality : null}
                options={[[null, "The device used last"], ...(link.away ?? []).map((a): [number | null, string] => [a.personality, a.nickname || a.name])]}
                onPick={async (personality) => {
                  const v = await api<{ devices: DeviceRow[]; away: Carried[]; yours?: Yours | null }>("/api/devices/yours", { personality });
                  setLink((l) => l && { ...l, devices: v.devices, away: v.away, yours: v.yours });
                }} ink={ink} />
            </YStack>
          ) : null}
        </Card>
      ) : null}

      {link.linked ? (
        <Card>
          <Eyebrow>ITS ROUTINES</Eyebrow>
          <Small>Run any of them from here. The board shows it running, and its answer comes back below.</Small>
          {link.routines.filter((t) => t.routines.length).map((t) => (
            <YStack key={t.name} gap={2} marginTop={6}>
              <Text fontFamily="$mono" fontSize={12} letterSpacing={1} color="$color10">{t.name} ({t.radio})</Text>
              <XStack gap={8} flexWrap="wrap">
                {t.routines.filter((r) => r !== "JOIN A NETWORK").map((r) =>
                  <Action key={r} label={r} onPress={() => run(`${t.name}/${r}`)} ink={ink} />)}
              </XStack>
            </YStack>
          ))}
          <Result link={link} id={ran} />
        </Card>
      ) : null}

      <DeviceSettingsCard ink={ink} />

      <Card>
        <Eyebrow>EVERY DEVICE'S REMOTES</Eyebrow>
        <Small>{`One list for every device with IR (C-165, DRAFT): a remote taught on any board -- FLARE then TEACH A REMOTE (power, volume up, volume down) -- or added here by its brand is taken by every board with IR the next time it is in touch, and one renamed or removed is renamed or removed on all of them. FLARE's buttons send from the one in use.`}</Small>
        {link.remotes.remotes.length === 0 ? <Small color="$color10">None learned yet.</Small> : null}
        {link.remotes.remotes.map((r, i) => (
          <XStack key={i} alignItems="center" gap={8} flexWrap="wrap" paddingVertical={4}>
            <Text flex={1} minWidth={140} fontSize={15} fontWeight={i === link.remotes.active ? "700" : "400"} color="$color12">
              {`${r.name}${i === link.remotes.active ? "  (in use)" : ""}`}</Text>
            <Text fontFamily="$mono" fontSize={11} color="$color10">
              {["POWER", "VOL +", "VOL -"].map((b, k) => r.buttons[k] ? b : `no ${b}`).join(" · ")}</Text>
            {i !== link.remotes.active ? <Action label="Use it" onPress={() => manage("activate", i)} ink={ink} /> : null}
            <Action label="Rename" onPress={() => { setRenaming(i); setNewName(r.name); }} ink={ink} />
            <Action label="Remove" onPress={() => manage("remove", i)} ink={ink} />
            {renaming === i ? (
              <XStack width="100%" gap={8} alignItems="center" flexWrap="wrap">
                <Input flex={1} minWidth={160} value={newName} onChangeText={setNewName} maxLength={16} autoFocus
                       placeholder="a name, up to 16 letters" backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
                <Action label="Save" onPress={() => rename(i)} ink={ink} />
                <Action label="Cancel" onPress={() => setRenaming(null)} ink={ink} />
              </XStack>
            ) : null}
          </XStack>
        ))}
        {/* learned on another device, and not yet taken by this one (it is, the next time it is in touch) */}
        {(shared?.remotes ?? []).filter((n) => !link.remotes.remotes.some((r) => r.name === n)).map((n) => (
          <XStack key={`shared-${n}`} alignItems="center" gap={8} paddingVertical={4}>
            <Text flex={1} fontSize={15} color="$color11">{n}</Text>
            <Small color="$color10">learned on another device; this one takes it when next in touch</Small>
          </XStack>
        ))}
        <Result link={link} id={managed} />
        <Text fontFamily="$mono" fontSize={11} letterSpacing={1} color="$color10" marginTop={8}>ADD ONE BY BRAND</Text>
        <XStack gap={8} flexWrap="wrap">
          {brands.map((b) => (
            <YStack key={b.brand} role="button" cursor="pointer" borderRadius={3} paddingHorizontal={14} paddingVertical={8}
                    borderWidth={1} borderColor={brand === b.brand ? "$color9" : "$color6"}
                    backgroundColor={brand === b.brand ? "$color9" : "$color1"} hoverStyle={{ borderColor: "$color9" }}
                    onPress={() => { setBrand(b.brand); setAt(0); setTried(null); setKept(null); }}>
              <Text fontSize={13} fontWeight={brand === b.brand ? "700" : "400"} color={brand === b.brand ? ink : "$color12"}>{b.brand}</Text>
            </YStack>
          ))}
        </XStack>
        {set ? (
          <YStack gap={4} marginTop={6}>
            <Small>{`Point the board's end at your TV and try its POWER${sets.length > 1 ? ` (${at + 1} of ${sets.length})` : ""}. If the TV answers, keep the remote: its volume buttons come with it.`}</Small>
            <XStack gap={8} flexWrap="wrap">
              <Action label="Try its POWER" onPress={tryPower} ink={ink} />
              <Action label="It worked: keep this remote" onPress={keepRemote} ink={ink} />
              {sets.length > 1 ? <Action label="Next" onPress={() => { setAt((at + 1) % sets.length); setTried(null); }} ink={ink} /> : null}
            </XStack>
            <Result link={link} id={kept ?? tried} />
            {!link.linked ? <Small>The board is not linked, so nothing will send yet.</Small> : null}
          </YStack>
        ) : null}
      </Card>

      <Card>
        <Eyebrow>EVERY DEVICE'S NETWORKS</Eyebrow>
        <Small>One list for all your devices (DRAFT): a network learned on any of them, or added here, is learned by every
          one the next time it is in touch, and one forgotten is forgotten by all. Each joins whichever it is near.</Small>
        {(link.shared ?? link.networks).length === 0 ? <Small color="$color10">None learned yet.</Small> : null}
        {(link.shared ?? link.networks).map((n, i) => (
          <XStack key={`${i}:${n}`} alignItems="center" gap={8} paddingVertical={2}>
            <Text flex={1} fontSize={15} fontWeight={n === link.currentNetwork ? "700" : "400"} color="$color12">
              {`${n}${n === link.currentNetwork ? "  (on it now)" : ""}`}</Text>
            <Action label="Forget everywhere" onPress={async () => setForgot((await api<{ id: number }>("/api/device/network", { op: "forget", ssid: n })).id)} ink={ink} />
          </XStack>
        ))}
        <Result link={link} id={forgot} />
        {!link.lan.open ? <Small color="$color9">For the board to reach this computer over Wi-Fi, the server has to listen
          on your network: set "host": "0.0.0.0" in server/config.json and restart the companion.</Small> : null}
        <XStack gap={8} flexWrap="wrap" marginTop={4}>
          <Input flexGrow={1} minWidth={160} value={ssid} onChangeText={setSsid} placeholder="network name"
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={13} />
          <Input flexGrow={1} minWidth={160} value={pass} onChangeText={setPass} placeholder="password" secureTextEntry
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={13} />
          <Action label="Add for every device" onPress={sendWifi} ink={ink} />
        </XStack>
        {wifiSent === -1 ? <Small>Added. Each device learns it when it is next in touch.</Small> : null}
        <Small color="$color10">A password goes only to a device that proves itself: down its cable, or over Wi-Fi with its
          own key (a board gets one the first time it is linked by cable). Never over the phone's Bluetooth.</Small>
      </Card>
    </YStack>
  );
}

// ---- C-53: pairing this phone with the companion -- the address the site shows, and its code, once ----
// ---- C-55, on the phone: the handheld over Bluetooth -- pair it once, and the phone carries its link from then on ----
export function HandheldCard({ ink }: { ink: string }) {
  const [h, setH] = useState<HandheldNow | null>(null);
  useEffect(() => HANDHELD!.watch(setH), []);
  if (!h) return null;
  const head = h.phase === "linked" ? `Linked to ${h.name}` : h.phase === "lost" ? "Out of range"
    : h.phase === "looking" ? "Looking…" : h.phase === "pairing" ? "Pairing…" : "Not paired";
  return (
    <Card borderLeftWidth={6} borderLeftColor={h.phase === "linked" ? "$color9" : "$color5"}>
      <Eyebrow>THE HANDHELD, ON THIS PHONE</Eyebrow>
      <Text fontSize={20} fontWeight="600" color="$color12">{head}</Text>
      <Small>{h.phase === "linked"
        ? (h.companion ? "This phone carries its link: its goal, its daemon and its routines, wherever you both go."
                       : "The companion is out of reach. The handheld keeps going, and what it does waits here.")
        : h.note || "Pair it once: on the handheld, ROUTINES, WHISPER, PAIR MY PHONE. Then press Pair below and type the code it shows."}</Small>
      {h.waiting ? <Small>{`${h.waiting} waiting for the companion`}</Small> : null}
      <XStack gap={8} flexWrap="wrap">
        {h.phase === "none" || h.phase === "lost" ? <Action label="Pair the handheld" ink={ink} onPress={() => HANDHELD!.pair()} /> : null}
        {h.phase !== "none" ? <Action label="Forget it" ink={ink} onPress={() => HANDHELD!.forget()} /> : null}
      </XStack>
    </Card>
  );
}
