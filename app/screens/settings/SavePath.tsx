// Where the save is, and the names it gives. (C-753: out of Settings.tsx.)
import { useCallback, useEffect, useState } from "react";
import { Input, Text, XStack, YStack } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { Settings } from "../../state/types";
import { Action, Card, Entry, Eyebrow, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";
import { GamesCard, SavesCard, useSaves } from "./Saves";   // C-215

// C-337 (the user, 2026-11-11): the QR pairs at once, past the name box -- so this phone's name on the companion, and
// the name your daemon calls you (the self's trainer, C-252), are set here after. Every word DRAFT.
export function Names({ ink }: { ink: string }) {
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
      <GamesCard onChosen={load} />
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
