// C-739 (the user, 2026-12-04): WIDGET SETTINGS, the gear above the daemon -- when TRAIN turns to SLEEP, what the fourth key
// opens, the four sites SITES shows (a site on one key is gone from the others' lists), where the site pane's home goes,
// the two lock-screen keys (the same rule between them), TALK ON THE LOCK SCREEN (iOS 18, BETA) and SOUND EFFECTS. Every
// list is read from THE PLACES (state/places.ts), so it stays as current as the app's tabs and sites. Every word DRAFT.
import { useState } from "react";
import { Image, Platform } from "react-native";
import { Modal, Pressable, ScrollView } from "../shared/pad/native";
import { Text, XStack, YStack } from "../shared/pad/controls";
import { free, type PlaceId } from "../../server/src/shared/places";
import { placeName, placeOptions, siteOf, SITES } from "../state/places";
import { useWidgetConfig } from "../state/widgetConfig";
import { jingle } from "../sound/jingles";
import { Choice, Eyebrow, Small } from "../shared/ui/ui";

const IOS18 = Platform.OS === "ios" && Number(String(Platform.Version).split(".")[0]) >= 18;

// a dropdown: the choice shown, and the list open beneath it when pressed
function Pick({ label, value, options, onPick }: { label: string; value: PlaceId; options: PlaceId[]; onPick: (p: PlaceId) => void }) {
  const [open, setOpen] = useState(false);
  const row = (p: PlaceId, chosen: boolean) => {
    const s = siteOf(p);
    return (
      <XStack alignItems="center" gap={8}>
        {s ? <Image source={SITES[s].icon} style={{ width: 20, height: 20 }} resizeMode="contain" /> : null}
        <Text fontFamily="$mono" fontSize={13} letterSpacing={1} fontWeight={chosen ? "700" : "400"} color="$color12">{placeName(p)}</Text>
      </XStack>);
  };
  return (
    <YStack gap={4}>
      <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} color="$color10">{label}</Text>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`${label}: ${placeName(value)}`}>
        <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={12} paddingVertical={9}
                borderRadius={6} borderWidth={1} borderColor={open ? "$color9" : "$color6"} backgroundColor="$color1">
          {row(value, true)}
          <Text color="$color10">{open ? "▴" : "▾"}</Text>
        </XStack>
      </Pressable>
      {open ? (
        <YStack borderRadius={6} borderWidth={1} borderColor="$color6" backgroundColor="$color2" overflow="hidden">
          {options.map((p) => (
            <Pressable key={p} onPress={() => { onPick(p); setOpen(false); }} accessibilityRole="button">
              <XStack paddingHorizontal={12} paddingVertical={9} backgroundColor={p === value ? "$color4" : "transparent"}>{row(p, p === value)}</XStack>
            </Pressable>))}
        </YStack>) : null}
    </YStack>
  );
}

export function WidgetSettings({ onClose }: { onClose: () => void }) {
  const [c, set] = useWidgetConfig();
  const close = () => { jingle("close"); onClose(); };
  const sites = placeOptions("site"), locks = placeOptions("lock");
  const hours = Array.from({ length: 12 }, (_, i) => 12 + i);
  const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <YStack flex={1} backgroundColor="$color1">
        <XStack paddingHorizontal={16} paddingVertical={12} justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor="$color4">
          <Eyebrow>WIDGET SETTINGS</Eyebrow>
          <Text role="button" aria-label="close" fontFamily="$mono" fontSize={13} letterSpacing={1} color="$color12" onPress={close}>DONE</Text>
        </XStack>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
          <YStack gap={6}>
            <Eyebrow>THE HOME-SCREEN WIDGET</Eyebrow>
            <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} color="$color10">LEARN TURNS TO SLEEP AT</Text>
            <Choice value={c.sleepFrom} options={hours.map((h) => [h, hourLabel(h)] as [number, string])} onPick={(h) => set({ sleepFrom: h })} />
          </YStack>
          <Pick label="THE FOURTH KEY" value={c.fourth} options={placeOptions("fourth")} onPick={(p) => set({ fourth: p })} />
          <YStack gap={10}>
            <Eyebrow>SITES</Eyebrow>
            <Small color="$color10">Press SITES at the top of the widget and its four keys become these. One site, one key.</Small>
            {[0, 1, 2, 3].map((i) => (
              <Pick key={i} label={`SITE ${i + 1}`} value={c.sites[i]} options={free(c.sites, i, sites)}
                    onPick={(p) => set({ sites: c.sites.map((x, j) => (j === i ? p : x)) })} />))}
          </YStack>
          <Pick label="A SITE'S HOME BUTTON GOES TO" value={c.home} options={placeOptions("home")} onPick={(p) => set({ home: p })} />
          <YStack gap={10}>
            <Eyebrow>THE LOCK SCREEN</Eyebrow>
            <Small color="$color10">{"Add DAEMONS' first and second keys to the lock screen; each opens what you choose here. One place, one key."}</Small>
            {[0, 1].map((i) => (
              <Pick key={i} label={i === 0 ? "FIRST LOCK KEY" : "SECOND LOCK KEY"} value={c.lock[i]} options={free(c.lock, i, locks)}
                    onPick={(p) => set({ lock: c.lock.map((x, j) => (j === i ? p : x)) })} />))}
            {IOS18 ? (
              <YStack gap={4}>
                <Text fontFamily="$mono" fontSize={10} letterSpacing={1.5} color="$color10">TALK ON THE LOCK SCREEN (BETA)</Text>
                <Choice value={c.lockTalk} options={[[false, "OPEN THE APP"], [true, "STAY ON THE LOCK SCREEN"]]} onPick={(v) => set({ lockTalk: v })} />
                <Small color="$color10">{"TALK, from the lock screen's controls. Staying on the lock screen listens and answers without unlocking."}</Small>
              </YStack>) : null}
          </YStack>
          <YStack gap={4}>
            <Eyebrow>SOUND EFFECTS</Eyebrow>
            <Choice value={c.sfx} options={[[true, "ON"], [false, "OFF"]]} onPick={(v) => set({ sfx: v })} />
            <Small color="$color10">{"The jingles for sites and buttons. The care's own phrases, the music and its voice always play: mute the phone for quiet."}</Small>
          </YStack>
        </ScrollView>
      </YStack>
    </Modal>
  );
}
