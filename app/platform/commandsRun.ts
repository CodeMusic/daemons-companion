// C-739: what TALK's trigger words do (server/src/shared/voicecommands.ts reads them): THE EASEL paints, IT SINGS sings
// about, its own song sung (with new words, "sing your song about ..."), a site or tab opened, REVERIE dreams. Each says
// back, in a line, what it did; a conversation is meshTalk's. Every word DRAFT.
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import type { Command } from "../../server/src/shared/voicecommands";
import type { SongPart } from "../../server/src/damagotchi/ownsong";
import { api, apiLater } from "./net";
import { voiceFile } from "./voiceFile";
import { ownSongUri } from "../sound/ownSong";
import { siteOf, tabOf, SITES, placeName } from "../state/places";
import { openSite } from "../shared/ui/SitePane";
import type { TABS } from "../state/types";

type Ctx = { name: string; setTab: (t: (typeof TABS)[number]) => void; close: () => void };
export type Done = { line: string; ms?: number };       // what to show, and how long anything it started will sound

let players: AudioPlayer[] = [];
const stopAll = () => { players.forEach((p) => { try { p.pause(); p.release(); } catch { /* gone */ } }); players = []; };
const play = (uri: string, at = 0) => {
  const p = createAudioPlayer({ uri }); players.push(p);
  if (at <= 0) p.play(); else setTimeout(() => { try { p.play(); } catch { /* gone */ } }, at);
};

type Song = { part: SongPart | null; share: number } | null;

// the phrases of its own part: a phrase ends after a held note (two beats or more), or at eight beats
export function phrasesOf(part: SongPart): { at: number; notes: number }[] {
  const beat = 60000 / part.bpm, out: { at: number; notes: number }[] = [];
  let t = 0, start = 0, n = 0, beats = 0;
  for (const [, b] of part.notes) {
    n++; beats += b; t += b * beat;
    if (b >= 2 || beats >= 8) { out.push({ at: start, notes: n }); start = t; n = 0; beats = 0; }
  }
  if (n) out.push({ at: start, notes: n });
  return out;
}

export async function run(cmd: Command, ctx: Ctx): Promise<Done> {
  stopAll();
  switch (cmd.kind) {
    case "paint":
      api("/api/paint", { prompt: cmd.rest }).catch(() => {});
      return { line: `${ctx.name} walks to its easel to paint ${cmd.rest}. It will hang in THE EASEL's gallery.` };
    case "sing":
      await api("/api/sing", { mode: "prompt", request: cmd.rest, style: "" });
      return { line: `${ctx.name} is making a song about ${cmd.rest}. It will be in IT SINGS when it is done.` };
    case "dream":
      api("/api/reverie/make", { side: "you", kind: "sleep", sound: cmd.rest, style: "" }).catch(() => {});
      return { line: `${ctx.name} is dreaming up a drift: ${cmd.rest}. It will be in REVERIE.` };
    case "open": {
      const s = cmd.place ? siteOf(cmd.place) : null, t = cmd.place ? tabOf(cmd.place) : null;
      ctx.close();
      if (s) openSite(s); else if (t) ctx.setTab(t);
      return { line: `Opening ${cmd.place ? (s ? SITES[s].name : placeName(cmd.place)) : "it"}.` };
    }
    case "singOwn": {
      const song = await api<Song>("/api/daemon/song");
      const uri = song?.part ? ownSongUri(song.part, song.share) : null;
      if (!uri || !song?.part) return { line: `${ctx.name} has no song of its own to sing yet.` };
      play(uri);
      return { line: `${ctx.name} sings its song, as far as it knows it.`, ms: partMs(song.part) };
    }
    case "singOwnAbout": {
      const song = await api<Song>("/api/daemon/song");
      if (!song?.part) return { line: `${ctx.name} has no song of its own to sing yet.` };
      const phrases = phrasesOf(song.part);
      const { lines } = await apiLater<{ lines: string[] }>("/api/sing/words", { about: cmd.rest, lines: phrases.map((p) => p.notes) });
      // each line in its voice, made before the melody starts, then said at its phrase
      const voices = await Promise.all(lines.map((text) =>
        apiLater<{ audioBase64?: string | null }>("/api/ai/speak", { text, daemon: true }).then((r) => r.audioBase64 ?? null).catch(() => null)));
      const melody = ownSongUri(song.part, song.share);
      if (melody) play(melody);
      voices.forEach((b64, i) => { if (b64 && phrases[i]) play(voiceFile(`sung-${i}`, b64).uri, phrases[i].at); });
      return { line: lines.join("\n"), ms: partMs(song.part) + 1500 };
    }
    default:
      return { line: "" };
  }
}
export const stopSinging = stopAll;
const partMs = (p: SongPart) => (p.notes.reduce((n, [, b]) => n + b, 0) * 60000) / p.bpm;
