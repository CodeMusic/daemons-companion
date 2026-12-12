// C-803: THE DAEMON SPEAKS, on the home screen -- the bubbles the companion says are showing and coming
// (server/src/damagotchi/bubbles.ts, GET /api/daemon/bubble), drawn as timeline entries so each comes and goes on time
// without asking again. A tap on one sounds its symbols' chord, or says an announcement's or a speech's words in the
// daemon's own voice: the voice the app already kept (app/platform/bubbles.ts hands it over), else the hub's, made already.
// ✕ closes it here, in the app and on the hub. Compiled into the app as well as the widget: a tap is an
// AudioPlaybackIntent, which iOS runs in the app's process so it may be heard (Care.swift). Every word DRAFT.
import AppIntents
import AVFoundation
import Foundation
import WidgetKit

struct WBubble: Codable, Hashable {
  let id: String
  let kind: String          // wish, need, lonely, announce, speak, dream
  let emoji: [String]
  let notes: [Int]
  let meaning: String
  var text: String? = nil
  let from: String
  let until: String
  var voice: Bool? = nil    // its words are in the daemon's voice on the hub already
  var fromDate: Date { isoDate(from) ?? .distantFuture }
  var untilDate: Date { isoDate(until) ?? .distantPast }
  func showing(at d: Date) -> Bool { fromDate <= d && d < untilDate }
}
struct BubbleAnswer: Decodable { let now: WBubble?; let next: [WBubble] }
struct BubbleVoice: Decodable { let audioBase64: String? }

enum Bubbles {
  static let emojiSeconds = 0.42   // app/sound/bubbleSound.ts EMOJI_MS: one symbol after another, each on its note

  static var closed: Set<String> {
    Set((Shared.string("bubblesClosed").flatMap { try? JSONDecoder().decode([String].self, from: Data($0.utf8)) }) ?? [])
  }
  static func close(_ id: String) {
    let ids = [id] + closed.filter { $0 != id }.prefix(39)
    if let d = try? JSONEncoder().encode(ids) { Shared.defaults?.set(String(decoding: d, as: UTF8.self), forKey: "bubblesClosed") }
  }
  /// the one tapped, whose words it shows for a minute
  static var opened: (id: String, at: Date)? {
    guard let id = Shared.string("bubbleOpened"), let at = Shared.defaults?.object(forKey: "bubbleOpenedAt") as? Date else { return nil }
    return (id, at)
  }
  static func open(_ id: String) { Shared.defaults?.set(id, forKey: "bubbleOpened"); Shared.defaults?.set(Date(), forKey: "bubbleOpenedAt") }

  /// the bubble showing at this moment, if any and not closed; a speech only where its voice is made
  static func showing(_ s: Snapshot?, at d: Date) -> WBubble? {
    let shut = closed
    return s?.bubbles?.first { $0.showing(at: d) && !shut.contains($0.id) && ($0.kind != "speak" || $0.voice == true) }
  }
  /// the moments a bubble comes, pops each symbol, and goes, between two times
  static func edges(_ s: Snapshot?, from: Date, until: Date) -> [Date] {
    var out: [Date] = []
    let shut = closed
    for b in s?.bubbles ?? [] where !shut.contains(b.id) {
      for k in 0...b.emoji.count {
        let t = b.fromDate.addingTimeInterval(Double(k) * emojiSeconds + (k == 0 ? 0 : 0.12))
        if t >= from && t < until { out.append(t) }
      }
      // a 📣 glows on and off a few times, as the app's shimmers
      if b.kind == "announce" { for k in 1...8 { let t = b.fromDate.addingTimeInterval(1.2 + Double(k) * 0.9); if t >= from && t < until { out.append(t) } } }
      if b.untilDate >= from && b.untilDate < until { out.append(b.untilDate) }
    }
    return out
  }
  /// how many of its symbols have popped in by this moment
  static func popped(_ b: WBubble, at d: Date) -> Int {
    let t = d.timeIntervalSince(b.fromDate)
    return max(0, min(b.emoji.count, Int((t - 0.12) / emojiSeconds) + 1))
  }

  /// its voice, kept by the app (the newest three), else nil
  static func keptVoice(_ id: String) -> Data? {
    struct Kept: Decodable { let id: String; let b64: String }
    guard let s = Shared.string("bubbleVoices"), let all = try? JSONDecoder().decode([Kept].self, from: Data(s.utf8)) else { return nil }
    return all.first { $0.id == id }.flatMap { Data(base64Encoded: $0.b64) }
  }
}

// The same sound as the app's (bubbleSound.ts): each note as its symbol appears, then all of them, the root an octave under
enum BubbleSound {
  static var player: AVAudioPlayer?
  static func chord(_ notes: [Int], edition: String?) -> Data? {
    guard !notes.isEmpty else { return nil }
    var v: [(Double, Double, Double, Double)] = notes.enumerated().map { (Double($1), Double($0) * Bubbles.emojiSeconds, 0.52, 0.62) }
    let at = Double(notes.count) * Bubbles.emojiSeconds + 0.14 - Bubbles.emojiSeconds / 2
    for n in notes { v.append((Double(n), at, 1.3, 0.5)) }
    v.append((Double(notes[0] - 12), at, 1.3, 0.32))
    let rate = 22050
    guard let ins = Instruments.all.first(where: { $0.edition == edition }) ?? Instruments.all.first, let pcm = CareSound.samples(ins), pcm.count > 1 else {
      return sines(v, rate: rate)
    }
    let rel = rate * ins.releaseMs / 1000, att = max(1, rate * ins.attackMs / 1000), dec = max(1, rate * ins.decayMs / 1000)
    let loops = ins.loopStart >= 0 && ins.loopEnd > ins.loopStart + 1 && ins.loopEnd <= pcm.count
    let end = v.map { $0.1 + $0.2 }.max() ?? 0
    var mix = [Double](repeating: 0, count: Int(end * Double(rate)) + rel + 1)
    for (midi, start0, dur, vel) in v {
      let start = Int(start0 * Double(rate)), held = Int(dur * Double(rate))
      let step = pow(2, (midi - Double(ins.root)) / 12) * Double(ins.rate) / Double(rate)
      var pos = 0.0, level = 0.0
      for i in 0..<(held + rel) where start + i < mix.count {
        if pos >= Double(loops ? ins.loopEnd : pcm.count - 1) { if !loops { break }; pos -= Double(ins.loopEnd - ins.loopStart) }
        let j = Int(pos), f = pos - Double(j)
        let a = Double(pcm[j]) / 32768, b = Double(pcm[min(j + 1, pcm.count - 1)]) / 32768
        if i < held { level = i < att ? Double(i) / Double(att) : i < att + dec ? 1 - (1 - ins.sustain) * Double(i - att) / Double(dec) : ins.sustain }
        let env = i < held ? level : level * (1 - Double(i - held) / Double(max(1, rel)))
        mix[start + i] += (a + (b - a) * f) * env * vel
        pos += step
      }
    }
    let peak = mix.reduce(0) { max($0, abs($1)) }, g = peak > 0 ? 0.7 / max(peak, 0.7) : 0
    return CareSound.wavData(mix.map { Int16(max(-1, min(1, $0 * g)) * 32767) }, rate: rate)
  }
  static func sines(_ v: [(Double, Double, Double, Double)], rate: Int) -> Data {
    let end = (v.map { $0.1 + $0.2 }.max() ?? 0) + 0.4
    var mix = [Double](repeating: 0, count: Int(end * Double(rate)))
    for (midi, at, dur, vel) in v {
      let f = 440 * pow(2, (midi - 69) / 12), s0 = Int(at * Double(rate)), n = Int((dur + 0.4) * Double(rate))
      for i in 0..<n where s0 + i < mix.count {
        let t = Double(i) / Double(rate)
        mix[s0 + i] += sin(2 * .pi * f * t) * min(1, Double(i) / 300) * exp(-t * 2.6) * vel * 0.3
      }
    }
    let peak = mix.reduce(0) { max($0, abs($1)) }, g = peak > 0.9 ? 0.9 / peak : 1
    return CareSound.wavData(mix.map { Int16(max(-1, min(1, $0 * g)) * 32767) }, rate: rate)
  }
  static func play(_ data: Data, loud: Float) {
    if Shared.snapshot?.sound == false { return }
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    try? session.setActive(true)
    player = try? AVAudioPlayer(data: data)
    player?.volume = loud
    player?.prepareToPlay()
    player?.play()
  }
  static func finish(atMost most: Double) async {
    guard let p = player, p.isPlaying else { return }
    try? await Task.sleep(nanoseconds: UInt64(min(most, max(0, p.duration - p.currentTime)) * 1_000_000_000))
  }
}

// A tap on the bubble: its words said in its voice where it has them, else its chord again
@available(iOS 17.0, *)
struct BubbleTapIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Hear your daemon"   // DRAFT
  @Parameter(title: "Bubble") var id: String
  init() {}
  init(id: String) { self.id = id }
  func perform() async throws -> some IntentResult {
    let s = Shared.snapshot, b = s?.bubbles?.first { $0.id == id }
    let loud = Float(min(1, Double(s?.volume ?? 60) / 70))
    var said = false
    if let b, b.text != nil, b.voice == true {
      Bubbles.open(id); WidgetCenter.shared.reloadAllTimelines()
      var voice = Bubbles.keptVoice(id)
      if voice == nil, let got: BubbleVoice = try? await Companion.call("/api/daemon/bubble/voice?id=\(id)") {
        voice = got.audioBase64.flatMap { Data(base64Encoded: $0) }
      }
      if let voice { BubbleSound.play(voice, loud: max(0.6, loud)); said = true }
      if said { let _: [String: Bool]? = try? await Companion.call("/api/daemon/bubble/played", post: true, quick: true, body: ["id": id]) }
    } else if let b, b.text != nil {
      Bubbles.open(id); WidgetCenter.shared.reloadAllTimelines()
    }
    if !said, let b, let data = BubbleSound.chord(b.notes, edition: s?.edition) { BubbleSound.play(data, loud: loud) }
    await BubbleSound.finish(atMost: 2)
    return .result()
  }
}

// ✕: closed here at once, and on the hub (so the app and the history know)
@available(iOS 17.0, *)
struct BubbleCloseIntent: AppIntent {
  static var title: LocalizedStringResource = "Close the bubble"   // DRAFT
  @Parameter(title: "Bubble") var id: String
  init() {}
  init(id: String) { self.id = id }
  func perform() async throws -> some IntentResult {
    Bubbles.close(id)
    WidgetCenter.shared.reloadAllTimelines()
    let _: [String: Bool]? = try? await Companion.call("/api/daemon/bubble/close", post: true, quick: true, body: ["id": id])
    return .result()
  }
}
