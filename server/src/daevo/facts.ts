// BRAIN: none -- parsing: ffprobe's JSON into a video's facts, and a file's path into its title
// C-860: pure and with no imports; the hub and a worker both use it. A fact the file does not state is null, never worked out.

export type Hdr = "sdr" | "hdr10" | "hdr10+" | "hlg" | "dolby vision";
export type VideoFacts = {
  codec: string; tag: string | null; profile: string | null; width: number; height: number; fps: number | null;
  bitDepth: number | null; chroma: "4:2:0" | "4:2:2" | "4:4:4" | null;
  primaries: string | null; transfer: string | null; matrix: string | null; hdr: Hdr | null;
  dolbyVision: { profile: number; level: number; compatibility: number } | null;
  mastering: { maxNits: number; minNits: number } | null;
  light: { maxCll: number; maxFall: number } | null;
};
export type AudioFacts = { codec: string; profile: string | null; channels: number | null; layout: string | null;
  language: string | null; title: string | null; lossless: boolean | null; first: boolean };
export type SubFacts = { codec: string; language: string | null; title: string | null; text: boolean | null; forced: boolean; first: boolean };
export type Facts = { container: string | null; seconds: number | null; bitRate: number | null; video: VideoFacts; audio: AudioFacts[]; subs: SubFacts[] };
/** `through`: the last episode of a file that holds several in a row */
export type Title = { kind: "film"; name: string; year: number | null }
                  | { kind: "episode"; show: string; season: number; episode: number; through: number | null; name: string | null };

/** moves on when factsOf would read the same file differently: a worker reads again what the hub holds at another */
export const FACTS_VERSION = 2;

export const VIDEO_FILE = /\.(mkv|mp4|m4v|mov|ts|m2ts|avi|webm)$/i;

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown): string | null => (typeof v === "string" && v !== "" && v !== "unknown" && v !== "N/A" ? v : null);

/** ffprobe writes numbers both as numbers and as strings */
function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

function fraction(v: unknown): number | null {
  const parts = typeof v === "string" ? v.split("/") : [];
  if (parts.length !== 2) return null;
  const top = num(parts[0]), bottom = num(parts[1]);
  return top === null || !bottom ? null : top / bottom;
}

/** a size, depth, rate, length, count or light level of zero or less is not known */
const positive = (n: number | null): number | null => (n !== null && n > 0 ? n : null);

const round3 = (n: number | null): number | null => (n === null ? null : Math.round(n * 1000) / 1000);

// the only shapes of pix_fmt that say their bit depth
const PLANAR_YUV = /^(?:yuv|yuvj|yuva)4(?:20|22|44)p(\d{1,2})?(?:le|be)?$/;

function depthOf(raw: unknown, pixFmt: string | null): number | null {
  const stated = positive(num(raw));
  if (stated !== null) return stated;
  const shape = pixFmt?.match(PLANAR_YUV);
  return shape ? Number(shape[1] ?? 8) : null;
}

function chromaOf(pixFmt: string | null): VideoFacts["chroma"] {
  if (pixFmt?.includes("420")) return "4:2:0";
  if (pixFmt?.includes("422")) return "4:2:2";
  return pixFmt?.includes("444") ? "4:4:4" : null;
}

function dolbyVisionOf(entry: Obj): VideoFacts["dolbyVision"] {
  const profile = num(entry.dv_profile), level = num(entry.dv_level), compatibility = num(entry.dv_bl_signal_compatibility_id);
  return profile === null || level === null || compatibility === null ? null : { profile, level, compatibility };
}

function masteringOf(entry: Obj): VideoFacts["mastering"] {
  const maxNits = positive(fraction(entry.max_luminance)), minNits = fraction(entry.min_luminance);
  return maxNits === null || minNits === null ? null : { maxNits, minNits };
}

function lightOf(entry: Obj): VideoFacts["light"] {
  const maxCll = positive(num(entry.max_content)), maxFall = positive(num(entry.max_average));
  return maxCll === null || maxFall === null ? null : { maxCll, maxFall };
}

const SDR = ["bt709", "smpte170m", "bt470bg", "gamma22", "gamma28", "iec61966-2-1"];

/** `framed`: a frame was read, the only place HDR10+ shows */
function hdrOf(transfer: string | null, dolby: boolean, framed: boolean, dynamic: boolean): Hdr | null {
  if (dolby) return "dolby vision";
  if (transfer === "smpte2084") return !framed ? null : dynamic ? "hdr10+" : "hdr10";
  if (transfer === "arib-std-b67") return "hlg";
  return transfer !== null && SDR.includes(transfer) ? "sdr" : null;
}

/** the file's own name for its codec, such as hvc1; ffprobe writes zeros for none */
function tagOf(v: unknown): string | null {
  const tag = text(v)?.toLowerCase() ?? null;
  return tag === "[0][0][0][0]" ? null : tag;
}

/** null without a codec and a size: there is nothing true to put in their place */
const DOVI = "DOVI configuration record";

/** `layers`: the file's other video streams; a two-track Dolby Vision file keeps its record on the second */
function videoOf(stream: Obj, frame: unknown, layers: Obj[] = []): VideoFacts | null {
  const codec = text(stream.codec_name), width = positive(num(stream.width)), height = positive(num(stream.height));
  if (codec === null || width === null || height === null) return null;
  const frames = obj(frame).frames, first: unknown = Array.isArray(frames) ? frames[0] : null;
  const framed = typeof first === "object" && first !== null && !Array.isArray(first);
  const side = [...list(stream.side_data_list), ...list(obj(first).side_data_list)];
  const entry = (type: string) => side.find((e) => e.side_data_type === type) ?? {};
  const pixFmt = text(stream.pix_fmt), transfer = text(stream.color_transfer);
  const layered = layers.flatMap((l) => list(l.side_data_list)).find((e) => e.side_data_type === DOVI) ?? {};
  const dolbyVision = dolbyVisionOf(entry(DOVI)) ?? dolbyVisionOf(layered);
  const dynamic = side.some((e) => text(e.side_data_type)?.includes("SMPTE2094-40"));
  return {
    codec, tag: tagOf(stream.codec_tag_string), profile: text(stream.profile), width, height, fps: positive(round3(fraction(stream.avg_frame_rate))),
    bitDepth: depthOf(stream.bits_per_raw_sample, pixFmt), chroma: chromaOf(pixFmt),
    primaries: text(stream.color_primaries), transfer, matrix: text(stream.color_space),
    hdr: hdrOf(transfer, dolbyVision !== null, framed, dynamic), dolbyVision,
    mastering: masteringOf(entry("Mastering display metadata")),
    light: lightOf(entry("Content light level metadata")),
  };
}

const flag = (stream: Obj, name: "attached_pic" | "default" | "forced") => num(obj(stream.disposition)[name]) === 1;

function tagsOf(stream: Obj) {
  const tags = obj(stream.tags), language = text(tags.language);
  return { language: language === "und" ? null : language, title: text(tags.title) };
}

const LOSSLESS = ["truehd", "mlp", "flac", "alac"];
const LOSSY = ["aac", "ac3", "eac3", "mp2", "mp3", "opus", "vorbis", "pcm_alaw", "pcm_mulaw"];

/** null: a codec not named here, or DTS without the profile that would tell */
function isLossless(codec: string, profile: string | null): boolean | null {
  if (codec === "dts") return profile === null ? null : profile.startsWith("DTS-HD MA");
  if (LOSSY.includes(codec)) return false;
  return LOSSLESS.includes(codec) || codec.startsWith("pcm_") ? true : null;
}

/** a track with no codec name is left out */
function audioOf(stream: Obj): AudioFacts[] {
  const codec = text(stream.codec_name), profile = text(stream.profile);
  if (codec === null) return [];
  return [{ codec, profile, channels: positive(num(stream.channels)), layout: text(stream.channel_layout), ...tagsOf(stream),
    lossless: isLossless(codec, profile), first: flag(stream, "default") }];
}

const TEXT_SUBS = ["subrip", "ass", "ssa", "webvtt", "mov_text", "text"];
const PICTURE_SUBS = ["hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"];

function subOf(stream: Obj): SubFacts[] {
  const codec = text(stream.codec_name);
  if (codec === null) return [];
  const isText = TEXT_SUBS.includes(codec) ? true : PICTURE_SUBS.includes(codec) ? false : null;
  return [{ codec, ...tagsOf(stream), text: isText, forced: flag(stream, "forced"), first: flag(stream, "default") }];
}

/** `probe`: ffprobe's JSON for -show_format -show_streams. `frame`: its JSON for the first video frame's side data, if read. */
export function factsOf(probe: unknown, frame?: unknown): Facts | null {
  const streams = list(obj(probe).streams), format = obj(obj(probe).format);
  const ofType = (type: string) => streams.filter((s) => s.codec_type === type);
  const pictures = ofType("video").filter((s) => !flag(s, "attached_pic")), picture = pictures[0];
  const video = picture ? videoOf(picture, frame, pictures.slice(1)) : null;
  if (!video) return null;
  return {
    container: text(format.format_name), seconds: positive(num(format.duration)), bitRate: positive(num(format.bit_rate)),
    video, audio: ofType("audio").flatMap(audioOf), subs: ofType("subtitle").flatMap(subOf),
  };
}

// S01E02, and a run in one file: S01E01-E02, S01E01E02E03, S01E01-03
const EPISODE = /(?<![A-Za-z0-9])S(\d{1,2})E(\d{1,3})((?:-?E\d{1,3}|-\d{1,3}(?![A-Za-z0-9]))*)(?!\d)/i;
// standing alone: between spaces, brackets or the ends of the stem
const YEAR = /(?<=^|[\s([{])(?:19|20)\d\d(?=$|[\s)\]}])/g;
// these cut a name anywhere; `web`, `hdr` and `uhd` are words of real titles too, so they cut only before another or at the end
const SURE_WORDS = "2160p|1080p|720p|480p|x264|x265|hevc|bluray|remux|webrip";
const UNSURE_WORDS = "web|hdr|uhd";
const WORD_ENDS = "(?=$|[\\s)\\]}])";
const RELEASE_WORD = new RegExp(
  `(?<=^|[\\s([{])(?:(?:${SURE_WORDS})${WORD_ENDS}` +
  `|(?:${UNSURE_WORDS})(?=$|[\\s()[\\]{}]+(?:$|(?:${SURE_WORDS}|${UNSURE_WORDS})${WORD_ENDS})))`, "i");
const SEASON_FOLDER = /^(?:(?:season|series) \d+|s\d{1,2}|specials)$/i;
// folders inside a show that are not its name, unless there is no other
const EXTRAS_FOLDER = /^(?:extras|featurettes|bonus)$/i;

const trimDashes = (s: string) => s.replace(/^[\s-]+|[\s-]+$/g, "");
const trimOpening = (s: string) => s.replace(/[\s\-([{]+$/, "");
const trimClosing = (s: string) => s.replace(/^[\s\-)\]}]+/, "");

function filmOf(stem: string, thisYear: number): Title {
  const last = [...stem.matchAll(YEAR)].filter((y) => Number(y[0]) <= thisYear + 1).at(-1);   // a later one is part of a name
  const year = last && trimOpening(stem.slice(0, last.index)) ? last : undefined;   // a year only after a name
  const found = stem.match(RELEASE_WORD)?.index;
  const word = year && found !== undefined && !trimOpening(stem.slice(0, found)) ? undefined : found;   // a name before it, when there is a year
  const end = year && word !== undefined ? Math.min(year.index, word) : year ? year.index : word;
  const name = end === undefined ? stem : trimOpening(stem.slice(0, end));
  return { kind: "film", name: name || stem, year: year ? Number(year[0]) : null };
}

/** `path` is relative to the offered folder, with `/` between parts */
export function titleOf(path: string, thisYear = new Date().getFullYear()): Title {
  const parts = path.split("/");
  const stem = parts[parts.length - 1].replace(/\.[^.]*$/, "").replace(/[._]/g, " ").trim();
  const found = stem.match(EPISODE);
  if (!found) return filmOf(stem, thisYear);
  const folders = parts.slice(0, -1).reverse().filter((p) => p !== "" && !SEASON_FOLDER.test(p));
  const folder = folders.find((p) => !EXTRAS_FOLDER.test(p)) ?? folders[0];
  const show = trimOpening(trimDashes(stem.slice(0, found.index))) || folder;
  if (!show) return filmOf(stem, thisYear);   // an episode needs a show
  const name = trimDashes(trimClosing(stem.slice(found.index! + found[0].length))) || null;
  const more = found[3].match(/\d+/g), through = more ? Number(more[more.length - 1]) : null;
  return { kind: "episode", show, season: Number(found[1]), episode: Number(found[2]), through: through !== null && through > Number(found[2]) ? through : null, name };
}
