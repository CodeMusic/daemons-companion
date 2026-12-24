// THE VAULT's backup (C-477). (C-753: out of Settings.tsx.)
import { useState } from "react";
import { Platform } from "react-native";
import { Input, Text } from "../../shared/pad/controls";
import { api } from "../../platform/net";
import { Action, Card, Eyebrow, Small } from "../../shared/ui/ui";
import { useApi } from "../../platform/useApi";

// ---- C-434, on the site: THE BACKUP -- every HOME and SHARED space kept sealed at THE VAULT, which holds no key. Off until
// turned on; the recovery code is in the answer to turning it on, shown here once and kept nowhere (the user, 2026-11-22). ----
// C-662: once a week (and on PROVE NOW) the hub proves it -- everything taken back from the vault into memory and opened.
type Proof = { at: string; ok: boolean; spaces: number; events: number; files: number; opened: number; wrong: string[] };
// C-672: a new hub (nothing of the household's on it yet: `fresh`) can instead take everything back with the recovery code
type BackupStatus = { on: boolean; vault: string | null; since?: string; spaces?: number; last?: string; error?: string; proved?: Proof | null;
                      fresh?: boolean };
type Restored = { spaces: number; events: number; blobs: number };
export function BackupCard({ ink }: { ink: string }) {
  const [b, setB] = useApi<BackupStatus>("/api/settings/backup");   // C-752
  const [code, setCode] = useState<string | null>(null), [said, setSaid] = useState(""), [doing, setDoing] = useState<"on" | "restore" | "prove" | null>(null);   // one at a time, each its own word
  const [url, setUrl] = useState(""), [token, setToken] = useState("");
  const [typed, setTyped] = useState(""), [restored, setRestored] = useState<Restored | null>(null);
  if (!b) return null;
  const setVault = async () => {
    try { setB(await api<BackupStatus>("/api/settings/backup/vault", { url, token })); setToken(""); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
  };
  const prove = async () => {
    if (doing) return;
    setDoing("prove");
    try { setB(await api<BackupStatus>("/api/settings/backup/prove", {})); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  // C-672: restored beside the hub's database; the server starts again and takes it, so wait for it to answer with the backup on
  const restore = async () => {
    if (doing) return;
    setDoing("restore");
    try {
      const x = await api<{ restored: Restored }>("/api/settings/backup/restore", { code: typed });
      setRestored(x.restored); setTyped(""); setSaid("");
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const now = await api<BackupStatus>("/api/settings/backup").catch(() => null);
        if (now?.on) { setB(now); break; }
      }
    }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  const turnOn = async () => {
    if (doing) return;
    setDoing("on");
    try { const x = await api<BackupStatus & { code: string }>("/api/settings/backup/on", {}); setCode(x.code); setB(x); setSaid(""); }
    catch (e) { setSaid((e as Error).message); }
    finally { setDoing(null); }
  };
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "");
  return (
    <Card>
      <Eyebrow>BACKUP</Eyebrow>
      {!b.vault ? <>
          <Small>No vault is set for this hub yet: its address, and this household's token there (THE VAULT prints it once). DRAFT</Small>
          <Input value={url} onChangeText={setUrl} placeholder="http://roverbyteseer:4760" autoCapitalize="none" autoCorrect={false}
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
          <Input value={token} onChangeText={setToken} placeholder="the household's token" autoCapitalize="none" autoCorrect={false} secureTextEntry
                 backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} />
          <Action label="Save" ink={ink} onPress={setVault} />
        </>
        : !b.on ? <>
          <Small>{`Keeps your goals and their ARETE, your journals and the rest of what is the household's sealed at THE VAULT (${b.vault}), which can never read them. You get a recovery code once: with it alone, a new hub gets everything back. DRAFT`}</Small>
          {!restored && doing !== "restore" ? <Action label={doing === "on" ? "Turning on..." : "Turn on"} ink={ink} onPress={turnOn} /> : null}
          {b.fresh && !restored && doing !== "on" ? <>
            <Small>A new hub? Take everything back from THE VAULT instead, with the household's recovery code. What this hub has now is kept aside, never deleted. DRAFT</Small>
            <Input value={typed} onChangeText={setTyped} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false}
                   backgroundColor="$color1" borderColor="$color6" color="$color12" fontSize={15} fontFamily="$mono" />
            <Action label={doing === "restore" ? "Restoring..." : "Restore"} ink={ink} onPress={restore} />
          </> : null}
          {restored ? <Small>{`Restored ${restored.spaces} space(s) -- ${restored.events} event(s), ${restored.blobs} file(s). The companion is starting again with them; this card follows once it answers. DRAFT`}</Small> : null}
        </>
        : <>
          <Small>{`On since ${when(b.since)}: ${b.spaces ?? 0} space(s) kept sealed at ${b.vault}.${b.last ? ` Last kept ${when(b.last)}.` : ""}${b.error ? ` ${b.error}` : ""} DRAFT`}</Small>
          <Small>{!b.proved ? "Not proved yet. Once a week the hub takes everything back from the vault, opens it and checks it against what it holds: a backup is only as good as a restore. DRAFT"
                  : b.proved.ok ? `Proved ${when(b.proved.at)}: every space came back from the vault and opened -- ${b.proved.events} event(s), ${b.proved.files} file(s) held, ${b.proved.opened} opened whole. DRAFT`
                  : `Not proved ${when(b.proved.at)}: ${b.proved.wrong.join("; ")}. DRAFT`}</Small>
          <Action label={doing === "prove" ? "Proving..." : "Prove now"} ink={ink} onPress={prove} />
        </>}
      {code ? <>
        <Small>Your recovery code. Write it down now: it is shown only this once, and kept nowhere. DRAFT</Small>
        <Text fontFamily="$mono" fontSize={17} color="$color12" {...(Platform.OS === "web" ? { userSelect: "text" } : { selectable: true })}>{code}</Text>
        <Action label="I wrote it down" ink={ink} onPress={() => setCode(null)} />
      </> : null}
      {said ? <Small>{said}</Small> : null}
    </Card>
  );
}
