// C-739: what TALK's trigger words do (server/src/shared/voicecommands.ts reads them): THE EASEL paints, IT SINGS sings
// about, its own song sung (with new words, "sing your song about ..."), a site or tab opened, REVERIE dreams. Each says
// back, in a line, what it did; a conversation is meshTalk's. Every word DRAFT.
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import type { Command } from "../../server/src/shared/voicecommands";
import type { SongPart } from "../../server/src/damagotchi/ownsong";
import { phrasesOf } from "../../server/src/damagotchi/singabout";
import { api, apiLater, authHeader, homeBase } from "./net";
import { ringOf, type Ring } from "./mesh";
import { voiceUri } from "./voiceFile";
import { ownSongUri, songTimes } from "../sound/ownSong";
import { inTime, type How } from "../../server/src/psyche/songstyle";   // T-831
import { siteOf, tabOf, SITES, placeName } from "../state/places";
import { openSite } from "../state/siteOpen";
import type { TABS } from "../state/types";

type Ctx = { name: string; setTab: (t: (typeof TABS)[number]) => void; close: () => void };
export type Done = { line: string; ms?: number };       // what to show, and how long anything it started will sound

let players: AudioPlayer[] = [];
let turn = 0;                                             // C-740: stopped or another begun while this one was being made: it stays quiet
const stopAll = () => { turn++; players.forEach((p) => { try { p.pause(); p.release(); } catch { /* gone */ } }); players = []; };
const play = (uri: string, at = 0) => {
  const p = createAudioPlayer({ uri }); players.push(p);
  if (at <= 0) p.play(); else setTimeout(() => { try { p.play(); } catch { /* gone */ } }, at);
};

type Song = { part: SongPart | null; share: number; how?: How | null } | null;   // T-831: as it feels now
type Sung = { id: string; state: "making" | "ready" | "failed"; file: string | null };
type Own = { lines: string[]; part: SongPart; share: number; sung: Sung | null; how?: How | null };

// C-740: the sung voice, loaded and ready to start with the melody -- null when it failed or is not made in a minute
async function sungVoice(first: Sung, wanted: () => boolean, most = 60000): Promise<AudioPlayer | null> {
  const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  let s = first;
  for (const until = Date.now() + most; s.state === "making" && wanted() && Date.now() < until;) {
    await pause(1000);
    s = await api<{ sung: Sung }>(`/api/sung/${s.id}`).then((r) => r.sung).catch(() => s);
  }
  if (!s.file || !wanted()) return null;
  const p = createAudioPlayer({ uri: `${homeBase()}${s.file}`, headers: authHeader() });
  for (const until = Date.now() + 8000; !p.isLoaded && wanted() && Date.now() < until;) await pause(100);
  if (p.isLoaded && wanted()) return p;
  p.release();
  return null;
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
      const uri = song?.part ? ownSongUri(song.part, song.share, 1, {}, song.how) : null;
      if (!uri || !song?.part) return { line: `${ctx.name} has no song of its own to sing yet.` };
      play(uri);
      return { line: `${ctx.name} sings its song, as far as it knows it.`, ms: song.how ? songTimes([song.part], song.how).ms : partMs(song.part) };
    }
    case "singOwnAbout": return singAbout(cmd.rest);
    default:
      return { line: "" };
  }
}
// its own song with new words about something: the carried daemon's, or (C-795: CHAT) the one named, as far as the ring allows
export async function singAbout(about: string, named?: { personality: number; ring: Ring }): Promise<Done> {
  stopAll();
  const mine = turn;
  // what is sung about is the player's own words: the hub is told how far they may go, and nothing under THIS PHONE
  const ring: Ring = named?.ring ?? await ringOf("talk");
  if (ring === "phone") return { line: "It sings with the hub, and THE MIND is set to THIS PHONE." };   // DRAFT
  const who = named ? { personality: named.personality } : {};
  const { lines, part, share, sung, how } = await apiLater<Own>("/api/sing/own", { about, ring, ...who });
  if (turn !== mine) return { line: "" };
  const melody = ownSongUri(part, share, 1, {}, how ? inTime(how) : null);   // T-831: kept to the written tempo, under the sung voice
  // C-740: SUNG on the melody's own notes, when the singing door has made it
  // C-801: the singing door can take minutes when the Tiiny is busy (2026-12-09: 2 min 34 s) -- CHAT waits 25 s for it
  const singer = sung && melody ? await sungVoice(sung, () => turn === mine, 25000) : null;
  if (turn !== mine) { singer?.release(); return { line: "" }; }
  if (singer && melody) {
    players.push(singer);
    play(melody); singer.play();
    return { line: lines.join("\n"), ms: partMs(part) + 1500 };
  }
  // C-801: no words came in time -- it hums its own song
  if (!lines.length) {
    if (melody) play(melody);
    return { line: "It hums its own song: no words came in time.", ms: partMs(part) + 1500 };   // DRAFT
  }
  // C-801: the words came but its singing voice did not -- the voice is the same busy one, so it is not asked again:
  // the words are shown on the melody
  if (sung) {
    if (melody) play(melody);
    return { line: lines.join("\n"), ms: partMs(part) + 1500 };
  }
  // else spoken: each line in its voice, made before the melody starts, then said at its phrase
  const phrases = phrasesOf(part);
  // C-801: the voice may be busy -- not made in 20 s, the line is shown and its melody played without it
  const soon = <T,>(p: Promise<T>) => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), 20000))]);
  const voices = await Promise.all(lines.map((text) => soon(
    apiLater<{ audioBase64?: string | null }>("/api/ai/speak", { text, ring, ...(named ? who : { daemon: true }) }).then((r) => r.audioBase64 ?? null).catch(() => null))));
  if (turn !== mine) return { line: "" };
  if (melody) play(melody);
  voices.forEach((b64, i) => { if (b64 && phrases[i]) play(voiceUri(`${named ? "chat-" : ""}sung-${i}`, b64), phrases[i].at); });
  return { line: lines.join("\n"), ms: partMs(part) + 1500 };
}
export const stopSinging = stopAll;
const partMs = (p: SongPart) => (p.notes.reduce((n, [, b]) => n + b, 0) * 60000) / p.bpm;
