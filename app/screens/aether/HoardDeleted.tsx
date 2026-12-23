// C-679 (the user, 2026-12-01): RECENTLY DELETED -- what was removed from THE HOARD is kept thirty days, then let go by
// the hub's sweep. Here its owner (or whoever removed it) BRINGS IT BACK, as it was and shared as it was, or DELETES IT
// NOW, behind a second tap. A daemon deleted from the household's hoard is here too, for the one who put it in: brought
// back, it is in the household's hoard again; deleted now, it is gone for good (it left its game when it was put in).
// A file's EARLIER VERSIONS -- what it was before it was put in again under its name -- are on its own page
// (HoardFile.tsx, Versions below). Every word DRAFT.
import { useCallback, useEffect, useState } from "react";
import { Text, XStack, YStack } from "../../shared/pad/controls";
import { sizeSaid } from "../../../server/src/hoard/rules";
import { deletedFiles, notYet, purgeDeleted, purgeVersion, restoreDeleted, restoreVersion, versionsOf, type Gone, type Held } from "../../platform/hoard";
import { api } from "../../platform/net";
import { Action, Art, Card, Eyebrow, Small, whenSaid } from "../../shared/ui/ui";

const OLDER = "This hub cannot keep what was removed yet. Update it (the hub's deploy), then come back.";
const DAY = 86_400_000;
/** how long before the sweep lets it go */
export const leftSaid = (purgeAt: number) => {
  const d = Math.max(0, Math.ceil((purgeAt - Date.now()) / DAY));
  return d <= 1 ? "let go within a day" : `kept ${d} more days`;
};
type DeletedDaemon = { id: string; species: number; nickname: string; level: number; edition: string; personality: number; deletedAt: string; purgeAt: string };

// a second tap, for anything that cannot be undone
function useSure() {
  const [sure, setSure] = useState("");
  const ask = (k: string) => { if (sure === k) { setSure(""); return true; } setSure(k); setTimeout(() => setSure((x) => (x === k ? "" : x)), 6000); return false; };
  return { sure, ask };
}

export function RecentlyDeleted({ ink, onRestored }: { ink: string; onRestored: () => void }) {
  const [files, setFiles] = useState<Gone[] | null>(null), [daemons, setDaemons] = useState<DeletedDaemon[] | null>(null);
  const [days, setDays] = useState(30), [said, setSaid] = useState(""), [busy, setBusy] = useState("");
  const { sure, ask } = useSure();
  const load = useCallback(() => {
    deletedFiles().then((r) => { setFiles(r.files); setDays(r.days); }).catch((e) => setSaid(notYet(e) ? OLDER : (e as Error).message));
    api<{ hoardDeleted?: DeletedDaemon[] | null }>("/api/trade").then((v) => setDaemons(v.hoardDeleted ?? [])).catch(() => setDaemons([]));
  }, []);
  useEffect(load, [load]);
  const act = async (key: string, f: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(key); setSaid("");
    try { await f(); setSaid(done); load(); onRestored(); } catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <YStack gap={14}>
      <Card>
        <Eyebrow>{"RECENTLY DELETED · DRAFT"}</Eyebrow>
        <Small>{`What you remove is kept here for ${days} days, then let go. Bring it back as it was, or delete it now.`}</Small>
        {!files ? <Small color="$color8">{said || "…"}</Small>
          : files.length ? files.map((f) => (
            <XStack key={f.id} gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" flexWrap="wrap">
              <YStack flex={1} minWidth={160}>
                <Text fontSize={15} fontWeight="600" color="$color12" numberOfLines={1}>{f.name}</Text>
                <Small color="$color10">{[sizeSaid(f.size), `removed ${whenSaid(new Date(f.gone).toISOString())}`, leftSaid(f.purgeAt),
                  f.versions ? `${f.versions} earlier version${f.versions === 1 ? "" : "s"} with it` : ""].filter(Boolean).join(" · ")}</Small>
              </YStack>
              <Action label={busy === `r${f.id}` ? "…" : "BRING IT BACK"} ink={ink} onPress={() => act(`r${f.id}`, () => restoreDeleted(f.id), `${f.name} is back.`)} />
              <Action label={sure === `p${f.id}` ? "TAP AGAIN: IT IS GONE FOR GOOD" : "DELETE NOW"} ink={ink}
                      onPress={() => { if (ask(`p${f.id}`)) act(`p${f.id}`, () => purgeDeleted(f.id), `${f.name} is deleted.`); }} />
            </XStack>
          )) : <Small color="$color10">Nothing you removed is waiting here.</Small>}
      </Card>
      {daemons && daemons.length ? (
        <Card>
          <Eyebrow>DAEMONS</Eyebrow>
          <Small color="$color10">Daemons you deleted from the household's hoard. Brought back, one is in the household's hoard again.</Small>
          {daemons.map((d) => (
            <XStack key={d.id} gap={10} alignItems="center" paddingVertical={8} borderTopWidth={1} borderColor="$color5" flexWrap="wrap">
              <YStack width={44} height={44} borderRadius={8} backgroundColor="$color3" alignItems="center" justifyContent="center"><Art path={`/art/species/${d.species}.png`} size={36} /></YStack>
              <YStack flex={1} minWidth={150}>
                <Text fontSize={15} fontWeight="600" color="$color12">{`${d.nickname} · LV ${d.level}`}</Text>
                <Small color="$color10">{`deleted ${whenSaid(d.deletedAt)} · ${leftSaid(new Date(d.purgeAt).getTime())}`}</Small>
              </YStack>
              <Action label={busy === `r${d.id}` ? "…" : "BRING IT BACK"} ink={ink} onPress={() => act(`r${d.id}`, () => api("/api/trade/hoard/restore", { id: d.id }), `${d.nickname} is in the household's hoard again.`)} />
              <Action label={sure === `p${d.id}` ? "TAP AGAIN: GONE FOR GOOD" : "DELETE NOW"} ink={ink}
                      onPress={() => { if (ask(`p${d.id}`)) act(`p${d.id}`, () => api("/api/trade/hoard/purge", { id: d.id }), `${d.nickname} is gone.`); }} />
            </XStack>
          ))}
        </Card>
      ) : null}
      {said && files ? <Small color="$color12">{said}</Small> : null}
    </YStack>
  );
}

/** C-679: a file's EARLIER VERSIONS, on its own page: anyone who may open it sees them; its owner brings one back (the
 *  file keeps its name and share; what it was becomes an earlier version) or deletes one now */
export function Versions({ f, ink, onChanged }: { f: Held; ink: string; onChanged: (f: Held) => void }) {
  const [list, setList] = useState<Gone[] | null>(null), [said, setSaid] = useState(""), [busy, setBusy] = useState("");
  const { sure, ask } = useSure();
  const load = useCallback(() => { versionsOf(f.id).then(setList).catch(() => setList([])); }, [f.id]);
  useEffect(load, [load, f.sha]);
  if (!list || !list.length) return null;
  const go = async (key: string, run: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(key); setSaid("");
    try { await run(); setSaid(done); load(); } catch (e) { setSaid((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <Card>
      <Eyebrow>EARLIER VERSIONS</Eyebrow>
      <Small color="$color10">What it was before it was put in again under this name. Each is kept thirty days after it was replaced.</Small>
      {list.map((v) => (
        <XStack key={v.id} gap={10} alignItems="center" paddingVertical={6} borderTopWidth={1} borderColor="$color5" flexWrap="wrap">
          <YStack flex={1} minWidth={150}>
            <Text fontSize={14} color="$color12">{`put in ${whenSaid(new Date(v.added).toISOString())}`}</Text>
            <Small color="$color10">{[sizeSaid(v.size), leftSaid(v.purgeAt)].join(" · ")}</Small>
          </YStack>
          {f.mine ? (<>
            <Action label={busy === `r${v.id}` ? "…" : "MAKE IT THIS ONE"} ink={ink}
                    onPress={() => go(`r${v.id}`, async () => onChanged(await restoreVersion(f.id, v.id)), "It is that version again. What it was is an earlier version now.")} />
            <Action label={sure === v.id ? "TAP AGAIN" : "DELETE NOW"} ink={ink}
                    onPress={() => { if (ask(v.id)) go(`p${v.id}`, () => purgeVersion(f.id, v.id), "That version is deleted."); }} />
          </>) : null}
        </XStack>
      ))}
      {said ? <Small color="$color12">{said}</Small> : null}
    </Card>
  );
}
