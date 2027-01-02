// BRAIN: none -- rules: whether Apple TV plays a video's file as it is, from its facts
// C-874: the hub's. What Apple's player is documented to open, not a promise. A fact not held counts as not playing.
import type { Facts, VideoFacts } from "./facts.js";

export type Why = "not read yet" | "container" | "video" | "audio";   // DRAFT
export type Plays = { plays: true } | { plays: false; why: Why };

const AUDIO = ["aac", "ac3", "eac3", "alac", "mp3"];
/** Apple's player generally refuses HEVC tagged hev1 */
const HEVC_TAGS = ["hvc1", "dvh1"];

// the facts are a node's word, so any of them may be missing (held from before it was read) or of a wrong type: not read
const text = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);

function videoStops(v: Partial<Record<keyof VideoFacts, unknown>> | null | undefined): Why | null {
  const codec = text(v?.codec), bits = num(v?.bitDepth), chroma = text(v?.chroma), tag = text(v?.tag), hevc = codec === "hevc";
  if (codec === null) return "not read yet";
  if (!hevc && codec !== "h264") return "video";
  if (bits !== null && bits !== 8 && !(hevc && bits === 10)) return "video";
  if (chroma !== null && chroma !== "4:2:0") return "video";
  if (hevc && tag !== null && !HEVC_TAGS.includes(tag)) return "video";
  return bits === null || chroma === null || (hevc && tag === null) ? "not read yet" : null;
}

export function playsOf(facts: Facts | null): Plays {
  const no = (why: Why): Plays => ({ plays: false, why });
  const container = text(facts?.container);
  if (!facts || container === null) return no("not read yet");
  if (!container.split(",").some((name) => name === "mp4" || name === "mov")) return no("container");
  const video = videoStops(facts.video);
  if (video) return no(video);
  if (!Array.isArray(facts.audio)) return no("not read yet");
  const codecs = facts.audio.map((a) => text(a?.codec));
  if (!codecs.length || codecs.some((c) => c !== null && AUDIO.includes(c))) return { plays: true };
  return no(codecs.includes(null) ? "not read yet" : "audio");
}
