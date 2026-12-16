// C-801: a daemon's own last verse in its own sung voice, kept on this phone once fetched (by the relay too, which carries
// JSON and no file), so Sing is heard at once and wherever the phone is.
import { songOf, wordsOf, type SongPart } from "../../server/src/damagotchi/ownsong";
import { api, ON_PHONE } from "./net";
import { keepVoice, keptVoice, voiceUri } from "./voiceFile";

type List = { species: number; shiny?: boolean; parts: { words: string; sung: { id: string; state: string } | null }[] };
export type Verse = { part: SongPart; voice: string | null };
const onSite = new Map<string, string>(), fetching = new Map<string, Promise<string | null>>();

function voiceOf(id: string): Promise<string | null> {
  const key = `verse:${id}`, had = ON_PHONE ? keptVoice(key)?.uri : onSite.get(id);
  if (had) return Promise.resolve(had);
  let p = fetching.get(id);
  if (!p) {
    p = api<{ audioBase64?: string }>(`/api/sung/${id}/voice`).then((r) => {
      if (!r.audioBase64) return null;
      if (ON_PHONE) return keepVoice(key, r.audioBase64).uri;
      onSite.set(id, voiceUri("verse", r.audioBase64));
      return onSite.get(id)!;
    }).catch(() => null).finally(() => fetching.delete(id));
    fetching.set(id, p);
  }
  return p;
}

/** Its verse, and its voice where the hub has sung it; the hub out of reach and nothing kept, its melody alone. */
export async function ownVerse(daemon: number, species: number): Promise<Verse | null> {
  const list = await api<List>(`/api/sung?personality=${daemon}`).catch(() => null);
  const part = songOf(list?.species ?? species, !!list?.shiny).at(-1);
  if (!part) return null;
  const row = list?.parts.filter((x) => x.words === wordsOf(part)).at(-1);
  return { part, voice: row?.sung?.state === "ready" ? await voiceOf(row.sung.id) : null };
}
