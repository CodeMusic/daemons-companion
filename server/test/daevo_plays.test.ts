import { describe, expect, it } from "vitest";
import type { AudioFacts, Facts, VideoFacts } from "../src/daevo/facts.js";
import { playsOf } from "../src/daevo/plays.js";

const VIDEO: VideoFacts = { codec: "h264", tag: "avc1", profile: "High", width: 1920, height: 1080, fps: 24, bitDepth: 8, chroma: "4:2:0",
  primaries: null, transfer: null, matrix: null, hdr: null, dolbyVision: null, mastering: null, light: null };
const audio = (...codecs: string[]): AudioFacts[] =>
  codecs.map((codec) => ({ codec, profile: null, channels: 2, layout: null, language: null, title: null, lossless: null, first: false }));
const BASE: Facts = { container: "mov,mp4,m4a,3gp,3g2,mj2", seconds: 60, bitRate: 1000, video: VIDEO, audio: audio("aac"), subs: [] };
const of = (more: Partial<Facts>) => playsOf({ ...BASE, ...more });
const video = (more: Partial<VideoFacts>) => of({ video: { ...VIDEO, ...more } });
const YES = { plays: true }, no = (why: string) => ({ plays: false, why });
const HEVC: Partial<VideoFacts> = { codec: "hevc", tag: "hvc1", bitDepth: 10 };

describe("whether a video plays on Apple TV", () => {
  it("plays H.264 and AAC in an MP4", () => { expect(playsOf(BASE)).toEqual(YES); });
  it("plays with no audio track", () => { expect(of({ audio: [] })).toEqual(YES); });
  it("does not play when the only audio is DTS", () => { expect(of({ audio: audio("dts") })).toEqual(no("audio")); });
  it("plays when one of its audio tracks can", () => { expect(of({ audio: audio("dts", "eac3") })).toEqual(YES); });
  it.each(["aac", "ac3", "eac3", "alac", "mp3"])("plays %s alone", (codec) => { expect(of({ audio: audio(codec) })).toEqual(YES); });
  it("does not play a Matroska file", () => { expect(of({ container: "matroska,webm" })).toEqual(no("container")); });
  it("has not read a file with no container", () => { expect(of({ container: null })).toEqual(no("not read yet")); });
  it("has not read a file with no facts", () => { expect(playsOf(null)).toEqual(no("not read yet")); });
  it("plays 10-bit HEVC tagged hvc1", () => { expect(video(HEVC)).toEqual(YES); });
  it("plays 8-bit HEVC", () => { expect(video({ ...HEVC, bitDepth: 8 })).toEqual(YES); });
  it("plays HEVC tagged dvh1", () => { expect(video({ ...HEVC, tag: "dvh1" })).toEqual(YES); });
  it("does not play HEVC tagged hev1", () => { expect(video({ ...HEVC, tag: "hev1" })).toEqual(no("video")); });
  it("has not read HEVC with no tag", () => { expect(video({ ...HEVC, tag: null })).toEqual(no("not read yet")); });
  it("has not read HEVC from facts made before tags", () => {
    const { tag: _, ...old } = { ...VIDEO, ...HEVC };
    expect(of({ video: old as VideoFacts })).toEqual(no("not read yet"));
  });
  it("does not play 12-bit HEVC", () => { expect(video({ ...HEVC, bitDepth: 12 })).toEqual(no("video")); });
  it("does not play 10-bit H.264", () => { expect(video({ bitDepth: 10 })).toEqual(no("video")); });
  it("does not play 4:2:2", () => { expect(video({ chroma: "4:2:2" })).toEqual(no("video")); });
  it("has not read H.264 of unknown bit depth", () => { expect(video({ bitDepth: null })).toEqual(no("not read yet")); });
  it("has not read H.264 of unknown chroma", () => { expect(video({ chroma: null })).toEqual(no("not read yet")); });
  it.each([["container", 7], ["container", ["mp4"]], ["container", {}], ["video", null], ["video", "h264"], ["video", { ...VIDEO, codec: 7 }], ["video", { ...VIDEO, bitDepth: "8" }],
    ["video", { ...VIDEO, chroma: 420 }], ["video", { ...VIDEO, ...HEVC, tag: 7 }], ["audio", null], ["audio", "aac"], ["audio", [null]], ["audio", [{ codec: 7 }]]])("has not read a file whose %s is %j", (key, value) => {
    expect(of({ [key]: value } as Partial<Facts>)).toEqual(no("not read yet"));
  });
  it("has not read facts that are no object", () => { for (const x of [7, "x", [], true]) expect(playsOf(x as unknown as Facts)).toEqual(no("not read yet")); });
  it("does not play VP9", () => { expect(video({ codec: "vp9", tag: null })).toEqual(no("video")); });
});
