import { describe, expect, it } from "vitest";
import { VIDEO_FILE, factsOf, titleOf } from "../src/daevo/facts.js";

const HDR10 = { format: { format_name: "matroska,webm", duration: "7200.500000", bit_rate: "62400000" }, streams: [
  { codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } },
  { codec_type: "video", codec_name: "hevc", profile: "Main 10", width: 3840, height: 2160, avg_frame_rate: "24000/1001", pix_fmt: "yuv420p10le",
    color_primaries: "bt2020", color_transfer: "smpte2084", color_space: "bt2020nc", disposition: { default: 1 },
    side_data_list: [{ side_data_type: "Mastering display metadata", max_luminance: "10000000/10000", min_luminance: "50/10000" },
                     { side_data_type: "Content light level metadata", max_content: 1000, max_average: 400 }] },
  { codec_type: "audio", codec_name: "truehd", channels: 8, channel_layout: "7.1", tags: { language: "eng", title: "Main" }, disposition: { default: 1 } },
  { codec_type: "audio", codec_name: "dts", profile: "DTS-HD MA", channels: 6, tags: { language: "und" }, disposition: { default: 0 } },
  { codec_type: "audio", codec_name: "ac3", channels: 6, disposition: {} },
  { codec_type: "subtitle", codec_name: "hdmv_pgs_subtitle", tags: { language: "eng" }, disposition: { forced: 1 } },
  { codec_type: "subtitle", codec_name: "subrip", disposition: { default: 1 } },
  { codec_type: "subtitle", codec_name: "something_new", disposition: {} },
] };

// a frame that was read and holds no side data
const FRAME = { frames: [{}] };

describe("a video's facts", () => {
  it("reads an HDR10 film as ffprobe tells it", () => {
    const f = factsOf(HDR10, FRAME)!;
    expect(f).toMatchObject({ container: "matroska,webm", seconds: 7200.5, bitRate: 62400000 });
    expect(f.video).toEqual({ codec: "hevc", tag: null, profile: "Main 10", width: 3840, height: 2160, fps: 23.976, bitDepth: 10, chroma: "4:2:0",
      primaries: "bt2020", transfer: "smpte2084", matrix: "bt2020nc", hdr: "hdr10", dolbyVision: null,
      mastering: { maxNits: 1000, minNits: 0.005 }, light: { maxCll: 1000, maxFall: 400 } });
    expect(f.audio).toEqual([
      { codec: "truehd", profile: null, channels: 8, layout: "7.1", language: "eng", title: "Main", lossless: true, first: true },
      { codec: "dts", profile: "DTS-HD MA", channels: 6, layout: null, language: null, title: null, lossless: true, first: false },
      { codec: "ac3", profile: null, channels: 6, layout: null, language: null, title: null, lossless: false, first: false }]);
    expect(f.subs.map((s) => [s.codec, s.text, s.forced, s.first])).toEqual([
      ["hdmv_pgs_subtitle", false, true, false], ["subrip", true, false, true], ["something_new", null, false, false]]);
  });
  it("knows Dolby Vision, HDR10+ and HLG by what the file says", () => {
    const v = HDR10.streams[1], only = (video: object) => ({ format: {}, streams: [video] });
    const dv = factsOf(only({ ...v, side_data_list: [{ side_data_type: "DOVI configuration record", dv_profile: 8, dv_level: 6, dv_bl_signal_compatibility_id: 1 }] }))!;
    expect(dv.video.hdr).toBe("dolby vision");
    expect(dv.video.dolbyVision).toEqual({ profile: 8, level: 6, compatibility: 1 });
    expect(factsOf(HDR10, { frames: [{ side_data_list: [{ side_data_type: "HDR Dynamic Metadata SMPTE2094-40 (HDR10+)" }] }] })!.video.hdr).toBe("hdr10+");
    expect(factsOf(only({ ...v, color_transfer: "arib-std-b67" }))!.video.hdr).toBe("hlg");
    expect(factsOf(only({ ...v, color_transfer: "bt709" }))!.video.hdr).toBe("sdr");
  });
  it("leaves out what the file does not say", () => {
    const f = factsOf({ streams: [{ codec_type: "video", codec_name: "h264", width: 1920, height: 1080, avg_frame_rate: "0/0", color_transfer: "unknown" }] })!;
    expect(f).toMatchObject({ container: null, seconds: null, bitRate: null, audio: [], subs: [] });
    expect(f.video).toMatchObject({ profile: null, fps: null, bitDepth: null, chroma: null, primaries: null, transfer: null, matrix: null, hdr: null, mastering: null, light: null });
    expect(factsOf({ streams: [{ codec_type: "video", codec_name: "h264", width: 1920, height: 1080, pix_fmt: "yuv420p" }] })!.video).toMatchObject({ bitDepth: 8, chroma: "4:2:0" });
  });
  it("reads the codec tag in lower case, and none for a tag of zeros", () => {
    const tag = (codec_tag_string?: string) => factsOf({ streams: [{ codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, codec_tag_string }] })!.video.tag;
    expect([tag("hvc1"), tag("HEV1"), tag("dvh1")]).toEqual(["hvc1", "hev1", "dvh1"]);
    for (const none of [undefined, "", "[0][0][0][0]"]) expect(tag(none)).toBeNull();
  });
  it("answers null for what is not a video", () => {
    for (const bad of [null, "text", 7, {}, { streams: "no" }, { streams: [{ codec_type: "audio", codec_name: "flac" }] },
                       { streams: [{ codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } }] }])
      expect(factsOf(bad)).toBeNull();
  });
  const video = { codec_type: "video", codec_name: "h264", width: 1920, height: 1080 };
  it("states nothing of a picture or a track it cannot name", () => {
    for (const missing of ["codec_name", "width", "height"]) expect(factsOf({ streams: [{ ...video, [missing]: undefined }] })).toBeNull();
    expect(factsOf({ streams: [video, { codec_type: "audio", channels: 2 }, { codec_type: "subtitle" }] })).toMatchObject({ audio: [], subs: [] });
  });
  it("knows lossless DTS by how its profile starts", () => {
    const lossless = (profile: string) => factsOf({ streams: [video, { codec_type: "audio", codec_name: "dts", profile }] })!.audio[0].lossless;
    for (const yes of ["DTS-HD MA", "DTS-HD MA + DTS:X", "DTS-HD MA + DTS:X IMAX"]) expect(lossless(yes)).toBe(true);
    for (const no of ["DTS-HD HRA", "DTS", "DTS-ES", "DTS 96/24"]) expect(lossless(no)).toBe(false);
  });
  it.each([
    ["yuv420p", 8, "4:2:0"], ["yuvj422p", 8, "4:2:2"], ["yuva444p12be", 12, "4:4:4"], ["yuv422p10le", 10, "4:2:2"],
    ["p210le", null, null], ["p010le", null, null], ["nv12", null, null], ["gbrp10le", null, null],
  ])("reads a bit depth from %s only where its shape says it", (pix_fmt, bitDepth, chroma) => {
    expect(factsOf({ streams: [{ ...video, pix_fmt }] })!.video).toMatchObject({ bitDepth, chroma });
    expect(factsOf({ streams: [{ ...video, pix_fmt, bits_per_raw_sample: "10" }] })!.video.bitDepth).toBe(10);
  });
  it("takes a zero or less for not known", () => {
    const of = (more: object, format: object = {}) => factsOf({ format, streams: [{ ...video, ...more }] });
    for (const more of [{ width: 0 }, { height: 0 }, { width: -1920 }, { height: "-1" }]) expect(of(more)).toBeNull();
    for (const avg_frame_rate of ["0/1", "-25/1"]) expect(of({ avg_frame_rate })!.video.fps).toBeNull();
    for (const bits_per_raw_sample of ["0", -8]) {
      expect(of({ bits_per_raw_sample })!.video.bitDepth).toBeNull();
      expect(of({ bits_per_raw_sample, pix_fmt: "yuv420p10le" })!.video.bitDepth).toBe(10);
    }
    for (const zero of ["0", "-1"]) expect(of({}, { duration: zero, bit_rate: zero })).toMatchObject({ seconds: null, bitRate: null });
  });
  it("leaves out a record with a value missing", () => {
    const of = (side: object) => factsOf({ streams: [{ ...video, color_transfer: "smpte2084", side_data_list: [side] }] }, FRAME)!.video;
    expect(of({ side_data_type: "DOVI configuration record", dv_profile: 8, dv_level: 6 })).toMatchObject({ dolbyVision: null, hdr: "hdr10" });
    expect(of({ side_data_type: "Mastering display metadata", max_luminance: "10000000/10000" })).toMatchObject({ mastering: null, hdr: "hdr10" });
    expect(of({ side_data_type: "Content light level metadata", max_content: 1000 })).toMatchObject({ light: null, hdr: "hdr10" });
  });
  it("takes a zero in HDR10 metadata for not given", () => {
    const of = (side: object) => factsOf({ streams: [{ ...video, side_data_list: [side] }] })!.video;
    const light = (max_content: unknown, max_average: unknown) => of({ side_data_type: "Content light level metadata", max_content, max_average }).light;
    for (const [cll, fall] of [[0, 400], [1000, 0], [0, 0], ["-1", 400]]) expect(light(cll, fall)).toBeNull();
    const mastering = (max_luminance: string, min_luminance: string) => of({ side_data_type: "Mastering display metadata", max_luminance, min_luminance }).mastering;
    for (const max of ["0/10000", "-10000/10000"]) expect(mastering(max, "50/10000")).toBeNull();
    expect(mastering("10000000/10000", "0/10000")).toEqual({ maxNits: 1000, minNits: 0 });
  });
  it("takes no channels, or fewer, for not known", () => {
    for (const channels of [0, "0", -2]) expect(factsOf({ streams: [video, { codec_type: "audio", codec_name: "aac", channels }] })!.audio[0].channels).toBeNull();
  });
  it("names no HDR kind for PQ when no frame was read", () => {
    const pq = { streams: [{ ...video, color_transfer: "smpte2084" }] };
    for (const frame of [undefined, null, "text", {}, { frames: [] }, { frames: "no" }, { frames: [null] }, { frames: [7] }])
      expect(factsOf(pq, frame)!.video).toMatchObject({ transfer: "smpte2084", hdr: null });
    expect(factsOf(pq, FRAME)!.video.hdr).toBe("hdr10");
    const dovi = { side_data_type: "DOVI configuration record", dv_profile: 5, dv_level: 6, dv_bl_signal_compatibility_id: 0 };
    expect(factsOf({ streams: [{ ...video, color_transfer: "smpte2084", side_data_list: [dovi] }] })!.video.hdr).toBe("dolby vision");
  });
  it("finds a Dolby Vision record kept on a second video track, and not one on an attached picture", () => {
    const dovi = { side_data_type: "DOVI configuration record", dv_profile: 7, dv_level: 4, dv_bl_signal_compatibility_id: 6 };
    const base = { ...video, color_transfer: "smpte2084" }, layer = { ...video, side_data_list: [dovi] };
    const two = factsOf({ streams: [base, layer] })!.video;
    expect(two).toMatchObject({ hdr: "dolby vision", dolbyVision: { profile: 7, level: 4, compatibility: 6 } });
    expect(factsOf({ streams: [base, { ...layer, disposition: { attached_pic: 1 } }] })!.video.dolbyVision).toBeNull();
  });
  it("says neither lossless nor not of a track the rules do not name", () => {
    const of = (codec_name: string, profile?: string) => factsOf({ streams: [video, { codec_type: "audio", codec_name, profile }] })!.audio[0].lossless;
    for (const codec of ["wavpack", "tta", "something_new", "dts"]) expect(of(codec)).toBeNull();
    expect(of("dts", "unknown")).toBeNull();
    for (const yes of ["truehd", "mlp", "flac", "alac", "pcm_s24le"]) expect(of(yes)).toBe(true);
    for (const no of ["ac3", "eac3", "aac", "mp2", "mp3", "opus", "vorbis", "pcm_alaw", "pcm_mulaw"]) expect(of(no)).toBe(false);
  });
});

describe("a video's title", () => {
  it.each([
    ["Lanterns/Season 01/Lanterns - S01E02 - The Ferry.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: "The Ferry" }],
    ["Lanterns/lanterns.s03e11.2160p.web.mkv", { kind: "episode", show: "lanterns", season: 3, episode: 11, through: null, name: "2160p web" }],
    ["Lanterns/Season 02/S02E04.mkv", { kind: "episode", show: "Lanterns", season: 2, episode: 4, through: null, name: null }],
    ["Films/The Long Tide (1999).mkv", { kind: "film", name: "The Long Tide", year: 1999 }],
    ["The.Long.Tide.1999.2160p.UHD.BluRay.REMUX.mkv", { kind: "film", name: "The Long Tide", year: 1999 }],
    ["Harbour_Lights_1080p_x265.mp4", { kind: "film", name: "Harbour Lights", year: null }],
    ["2001 Nights (2019).mkv", { kind: "film", name: "2001 Nights", year: 2019 }],
    ["clip.mkv", { kind: "film", name: "clip", year: null }],
    ["1080p.mkv", { kind: "film", name: "1080p", year: null }],
    ["2001 Nights.mkv", { kind: "film", name: "2001 Nights", year: null }],
    ["1999.mkv", { kind: "film", name: "1999", year: null }],
    ["S01E02.mkv", { kind: "film", name: "S01E02", year: null }],
    ["Lanterns/S01E02.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: null }],
    ["The Film (Uncut) (1999).mkv", { kind: "film", name: "The Film (Uncut)", year: 1999 }],
    ["The Film [Uncut] - [1999].mkv", { kind: "film", name: "The Film [Uncut]", year: 1999 }],
    ["The Film (Uncut) 1080p.mkv", { kind: "film", name: "The Film (Uncut)", year: null }],
    ["Lanterns S01E1234.mkv", { kind: "film", name: "Lanterns S01E1234", year: null }],
    ["Chess1e2.mkv", { kind: "film", name: "Chess1e2", year: null }],
    ["The Long Tide {1999}.mkv", { kind: "film", name: "The Long Tide", year: 1999 }],
    ["The Long Tide {1080p}.mkv", { kind: "film", name: "The Long Tide", year: null }],
    ["The Web of Lies.mkv", { kind: "film", name: "The Web of Lies", year: null }],
    ["Harbour.Lights.WEB.1080p.mkv", { kind: "film", name: "Harbour Lights", year: null }],
    ["Harbour Lights [WEB] [HDR].mkv", { kind: "film", name: "Harbour Lights", year: null }],
    ["Harbour Lights UHD.mkv", { kind: "film", name: "Harbour Lights", year: null }],
    ["Harbour Lights (UHD).mkv", { kind: "film", name: "Harbour Lights", year: null }],
    ["Harbour HDR Edition.mkv", { kind: "film", name: "Harbour HDR Edition", year: null }],
    ["TV/Lanterns/S01E02.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: null }],
    ["TV/Lanterns/Season 1/S01E02.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: null }],
    ["Lanterns/series 2/S02E04.mkv", { kind: "episode", show: "Lanterns", season: 2, episode: 4, through: null, name: null }],
    ["Lanterns/S2/S02E04.mkv", { kind: "episode", show: "Lanterns", season: 2, episode: 4, through: null, name: null }],
    ["Lanterns/Specials/S00E01.mkv", { kind: "episode", show: "Lanterns", season: 0, episode: 1, through: null, name: null }],
    ["Season 01/S01E02.mkv", { kind: "film", name: "S01E02", year: null }],
    ["Lanterns [S01E02] The Ferry.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: "The Ferry" }],
    ["Lanterns - (S01E02) - The Ferry.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: "The Ferry" }],
    ["Lanterns/[S01E02].mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: null }],
    ["Lanterns S01E01-E02 The Ferry.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 1, through: 2, name: "The Ferry" }],
    ["Lanterns/S01E01E02.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 1, through: 2, name: null }],
    ["Lanterns S01E02-E02.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 2, through: null, name: null }],
    ["Lanterns S01E01-E02-E03.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 1, through: 3, name: null }],
    ["Lanterns S01E01-02 The Ferry.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 1, through: 2, name: "The Ferry" }],
    ["Lanterns S01E01-720p.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 1, through: null, name: "720p" }],
    ["Extras/Season 1/S01E01.mkv", { kind: "episode", show: "Extras", season: 1, episode: 1, through: null, name: null }],
    ["Remux (2020).mkv", { kind: "film", name: "Remux", year: 2020 }],
    ["[1080p] Film (2010).mkv", { kind: "film", name: "[1080p] Film", year: 2010 }],
    ["Lanterns/Season 01/Extras/S01E00.mkv", { kind: "episode", show: "Lanterns", season: 1, episode: 0, through: null, name: null }],
    ["Harbour Lights 1080p 1999.mkv", { kind: "film", name: "Harbour Lights", year: 1999 }],
    ["Harbour 2049.mkv", { kind: "film", name: "Harbour 2049", year: null }],
    ["Harbour 2049 (2017).mkv", { kind: "film", name: "Harbour 2049", year: 2017 }],
    ["Harbour (2028).mkv", { kind: "film", name: "Harbour", year: 2028 }],
    ["Harbour (2029).mkv", { kind: "film", name: "Harbour (2029)", year: null }],
  ])("%s", (path, title) => { expect(titleOf(path, 2027)).toEqual(title); });
  it("knows a video file by its ending", () => {
    for (const yes of ["a.mkv", "a.MP4", "a.m2ts", "a.webm"]) expect(VIDEO_FILE.test(yes)).toBe(true);
    for (const no of ["a.srt", "a.nfo", "a.mkv.part", "mkv"]) expect(VIDEO_FILE.test(no)).toBe(false);
  });
});
