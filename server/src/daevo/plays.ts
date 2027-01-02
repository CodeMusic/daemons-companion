// BRAIN: none -- rules: whether Apple TV plays a video's file as it is, from its facts
// C-874: the hub's. What Apple's player is documented to open, not a promise. A fact not held counts as not playing.
import type { Facts, VideoFacts } from "./facts.js";

export type Why = "not read yet" | "container" | "video" | "audio";   // DRAFT
export type Plays = { plays: true } | { plays: false; why: Why };

const AUDIO = ["aac", "ac3", "eac3", "alac", "mp3"];
/** Apple's player generally refuses HEVC tagged hev1 */
const HEVC_TAGS = ["hvc1", "dvh1"];

/** `==` null: facts held from before a field was read have no such key */
function videoStops(v: VideoFacts): Why | null {
  const hevc = v.codec === "hevc";
  if (!hevc && v.codec !== "h264") return "video";
  if (v.bitDepth != null && v.bitDepth !== 8 && !(hevc && v.bitDepth === 10)) return "video";
  if (v.chroma != null && v.chroma !== "4:2:0") return "video";
  if (hevc && v.tag != null && !HEVC_TAGS.includes(v.tag)) return "video";
  return v.bitDepth == null || v.chroma == null || (hevc && v.tag == null) ? "not read yet" : null;
}

export function playsOf(facts: Facts | null): Plays {
  const no = (why: Why): Plays => ({ plays: false, why });
  if (facts?.container == null) return no("not read yet");
  if (!facts.container.split(",").some((name) => name === "mp4" || name === "mov")) return no("container");
  const video = videoStops(facts.video);
  if (video) return no(video);
  return facts.audio.length && !facts.audio.some((a) => AUDIO.includes(a.codec)) ? no("audio") : { plays: true };
}
