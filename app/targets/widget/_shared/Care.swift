// C-100: the widget's buttons -- FEED, WATER, TRAIN, and SLEEP (C-114), as the app's LifeCard has them (C-13) -- each an App Intent,
// so it runs from the home screen without opening the app.
// C-122: it lives in _shared/, compiled into the app as well as the widget: each button is an AudioPlaybackIntent, which
// iOS runs in the app's own process (a widget extension may not play sound -- the user, 2026-10-15: "the widget buttons
// work but no sound"), so the care's phrase is heard. The App Group is shared, so the press reaches the widget the same.
// C-122: the happy path first (the user, 2026-10-15: "presume the happy path, show the screen feedback and then send to the
// server"). A press counts at once, the widget is asked to redraw, the care's phrase plays, and only then is the companion
// asked; its answer quietly corrects the counts. If it cannot be reached the press is kept (C-87) and nothing on screen says so.
import AppIntents
import AVFoundation
import WidgetKit

enum CareKind: String {
  case feed, water, train, sleep, wake   // C-301: WAKE, in TRAIN's place while it sleeps
  var said: String { switch self { case .feed: "Eaten."; case .water: "Drank."; case .train: "Trained."; case .sleep: "Asleep."; case .wake: "Awake." } }   // DRAFT
}

// What the press does to the day, assumed before anyone answers -- the same rule the phone alone has always used (C-111)
func presume(_ kind: CareKind, _ s: inout Snapshot) {
  switch kind {
  case .feed: s.fed = min(3, s.fed + 1); s.tired = s.tired == "asleep" ? "awake" : s.tired   // tended, it wakes (C-114)
  case .water: s.watered = min(3, s.watered + 1); s.tired = s.tired == "asleep" ? "awake" : s.tired
  case .train: s.trained = true; s.tired = s.tired == "asleep" ? "awake" : s.tired
  case .sleep: s.tired = "asleep"; s.wakesAt = nil
  case .wake: s.tired = isNight(Date()) ? "drowsy" : "awake"; s.wakesAt = nil
  }
  s.said = kind.said; s.did = kind.rawValue; s.at = Date()
}

func care(_ kind: CareKind) async {
  guard var s = Shared.snapshot, s.carries else { return }
  presume(kind, &s)
  Shared.snapshot = s
  WidgetCenter.shared.reloadAllTimelines()          // drawn now, not after the companion answers
  CareSound.play(kind)
  if Shared.alone { Shared.keep(kind.rawValue); await CareSound.finish(); return }   // C-111: tended when the app opens
  do {
    let l: Life = try await Companion.call("/api/daemon/\(kind.rawValue)", post: true)
    if var now = Shared.snapshot {                   // a second press may have landed meanwhile: correct the counts only
      now.word = l.word; now.fed = l.fed.today; now.watered = l.watered.today; now.trained = l.trained; now.tired = l.tired
      now.cue = l.cue; now.wakesAt = isoDate(l.wakesAt)   // C-300
      if let r = l.care?.rest { now.rest = r }       // C-279
      if let lv = l.level { now.level = lv }
      if let g = l.song, now.song != nil {           // C-418: where its song stands, now the companion has taught it
        now.song?.share = g.share; now.song?.ready = g.ready; now.song?.trainsToday = g.trainsToday
      }
      Shared.snapshot = now
    }
  } catch {
    Shared.keep(kind.rawValue)                       // C-87: nothing lost -- the app sends it from home
  }
  await CareSound.finish()
}

// C-122: each care's phrase of DAEMONS' music, as the app (careSound.ts) and the boards (tunes.h TUNE_FED ...) play it -- a
// square wave on the day's note. Made in memory, so the widget carries no sound files. Change the notes in all three together.
enum CareSound {
  static let tunes: [CareKind: [(Int, Int)]] = [
    .feed:  [(0, 230), (-3, 115), (0, 115), (2, 230), (0, 115), (-3, 330)],                       // BLANCHE
    .water: [(0, 120), (-2, 120), (-4, 120), (-5, 120), (-4, 120), (-2, 120), (0, 300)],          // VERDIGRIS
    .train: [(0, 140), (0, 140), (2, 140), (4, 140), (7, 140), (7, 320)],                         // BRAZEN
    .sleep: [(0, 360), (-5, 360), (-9, 360), (-5, 360), (-7, 360), (-9, 360), (-10, 800)],        // HALFTONE, slowed
  ]
  static var player: AVAudioPlayer?
  static var length: Double = 0

  // The day's note, as tunes.h's dayRoot: Sunday C ... Saturday B
  static var dayRoot: Int { [72, 74, 76, 77, 79, 81, 83][(Calendar.current.component(.weekday, from: Date()) + 6) % 7] }

  // T-425: the phrase on the save's own instrument -- DAEMONS' harp for CONTENT, flute for CONTEXT (Instruments.swift,
  // written from server/data/sounds/ by firmware/common/instruments.py) -- rendered as the app and the Tab5 render it
  // (app/sound/instrument.ts): each note the sample played faster or slower to its pitch, looped while held or played out, under
  // its attack, decay, sustain and release, the release ringing under the next. The square wave only if there is none.
  static var loaded: [String: [Int16]] = [:]
  static func samples(_ i: InstrumentSpec) -> [Int16]? {
    if let s = loaded[i.name] { return s }
    guard let d = Data(base64Encoded: i.samples64) else { return nil }
    let s = d.withUnsafeBytes { Array($0.bindMemory(to: Int16.self)).map { Int16(littleEndian: $0) } }
    loaded[i.name] = s
    return s
  }
  static func sampled(_ tune: [(Int, Int)], root: Int, edition: String?) -> Data? {
    guard let ins = Instruments.all.first(where: { $0.edition == edition }) ?? Instruments.all.first, let pcm = samples(ins), pcm.count > 1
    else { return nil }
    let rate = 22050, rel = rate * ins.releaseMs / 1000
    let att = max(1, rate * ins.attackMs / 1000), dec = max(1, rate * ins.decayMs / 1000)
    let loops = ins.loopStart >= 0 && ins.loopEnd > ins.loopStart + 1 && ins.loopEnd <= pcm.count
    var at: [Int] = [], t = 0
    for (_, ms) in tune { at.append(t); t += rate * ms / 1000 }
    var mix = [Double](repeating: 0, count: t + rel)
    for (k, (semis, ms)) in tune.enumerated() where semis != 127 {
      let held = rate * ms / 1000
      let step = pow(2, Double(root + semis - ins.root) / 12) * Double(ins.rate) / Double(rate)
      var pos = 0.0, level = 0.0
      for i in 0..<(held + rel) where at[k] + i < mix.count {
        if pos >= Double(loops ? ins.loopEnd : pcm.count - 1) { if !loops { break }; pos -= Double(ins.loopEnd - ins.loopStart) }
        let j = Int(pos), f = pos - Double(j)
        let a = Double(pcm[j]) / 32768, b = Double(pcm[min(j + 1, pcm.count - 1)]) / 32768
        if i < held { level = i < att ? Double(i) / Double(att) : i < att + dec ? 1 - (1 - ins.sustain) * Double(i - att) / Double(dec) : ins.sustain }
        let env = i < held ? level : level * (1 - Double(i - held) / Double(max(1, rel)))
        mix[at[k] + i] += (a + (b - a) * f) * env
        pos += step
      }
    }
    let peak = mix.reduce(0) { max($0, abs($1)) }, g = peak > 0 ? 0.7 / max(peak, 0.7) : 0   // never louder than the sample
    return wavData(mix.map { Int16(max(-1, min(1, $0 * g)) * 32767) }, rate: rate)
  }
  // C-418: the part it is learning as it knows it (server/src/damagotchi/ownsong.ts, app/sound/ownSong.ts: the same sound) -- a note
  // learned sung clear; a note not yet learned its candidates in the key at once, the true one louder the surer it is,
  // over a hiss that fades as it closes; the part's bass under it, softly. Notes may sound together, so each is mixed in
  // at its own start.
  static func ownSong(_ s: SongSnap, edition: String?) -> Data? {
    guard let p = s.part, let ins = Instruments.all.first(where: { $0.edition == edition }) ?? Instruments.all.first,
          let pcm = samples(ins), pcm.count > 1 else { return nil }
    let rate = 22050, beat = 60 / p.bpm
    var notes: [(Int, Double, Double, Double)] = [], hiss: [(Double, Double, Double)] = [], t = 0.0
    for (i, n) in SongMath.heard(s, share: s.share).enumerated() {
      let held = n.beats * beat * 0.95
      if n.sure >= 1 { notes.append((n.midi, t, held, 0.8)) } else {
        let w = 0.25 + 0.75 * n.sure, others = Array(n.candidates.dropFirst())
        notes.append((n.midi, t, held, 0.7 * w))
        for (k, c) in others.enumerated() {
          let lag = Double((i * 7 + k * 13) % 9) * 0.004
          notes.append((c, t + lag, max(0.04, held - lag), 0.7 * (1 - w) * 2.2 / Double(max(1, others.count))))
        }
        hiss.append((t, held, s.floor * (1 - n.sure) * (1 - n.sure)))
      }
      t += n.beats * beat
    }
    t = 0
    for b in p.bass { notes.append((Int(b[0]), t, b[1] * beat * 0.9, 0.22 + 0.25 * s.share)); t += b[1] * beat }
    let rel = rate * ins.releaseMs / 1000
    let att = max(1, rate * ins.attackMs / 1000), dec = max(1, rate * ins.decayMs / 1000)
    let loops = ins.loopStart >= 0 && ins.loopEnd > ins.loopStart + 1 && ins.loopEnd <= pcm.count
    let end = max(notes.map { $0.1 + $0.2 }.max() ?? 0, hiss.map { $0.0 + $0.1 }.max() ?? 0)
    var mix = [Double](repeating: 0, count: Int(end * Double(rate)) + rel + 1)
    for (midi, at, dur, vel) in notes {
      let start = Int(at * Double(rate)), held = Int(dur * Double(rate))
      let step = pow(2, Double(midi - ins.root) / 12) * Double(ins.rate) / Double(rate)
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
    var seed: UInt32 = 0x2545F491, low = 0.0                 // the same hiss every time, softened
    for (at, dur, level) in hiss {
      let a = Int(at * Double(rate)), n = Int(dur * Double(rate)), edge = Double(rate) * 0.02
      for i in 0..<n where a + i < mix.count {
        seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5
        low += 0.25 * (Double(seed) / 4294967296 * 2 - 1 - low)
        mix[a + i] += low * level * min(1, Double(i) / edge, Double(n - i) / edge)
      }
    }
    let peak = mix.reduce(0) { max($0, abs($1)) }, g = peak > 0 ? 0.7 / max(peak, 0.7) : 0
    return wavData(mix.map { Int16(max(-1, min(1, $0 * g)) * 32767) }, rate: rate)
  }

  static func wavData(_ samples: [Int16], rate: Int) -> Data {
    var d = Data()
    func u32(_ x: Int) { withUnsafeBytes(of: UInt32(x).littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ x: Int) { withUnsafeBytes(of: UInt16(x).littleEndian) { d.append(contentsOf: $0) } }
    d.append(contentsOf: Array("RIFF".utf8)); u32(36 + samples.count * 2); d.append(contentsOf: Array("WAVEfmt ".utf8))
    u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16)
    d.append(contentsOf: Array("data".utf8)); u32(samples.count * 2)
    for s in samples { withUnsafeBytes(of: s.littleEndian) { d.append(contentsOf: $0) } }
    return d
  }

  static func wav(_ tune: [(Int, Int)], root: Int) -> Data {
    let rate = 22050
    var samples: [Int16] = []
    for (semis, ms) in tune {
      let f = 440 * pow(2, Double(root + semis - 69) / 12), n = rate * ms / 1000, gap = Int(Double(rate) * 0.012)
      for i in 0..<n {
        let env = min(1, Double(i) / 80) * (Double(i) < Double(n) * 0.8 ? 1 : max(0, Double(n - i) / (Double(n) * 0.2)))
        let wave = (Double(i) * f / Double(rate)).truncatingRemainder(dividingBy: 1) < 0.5 ? 0.22 : -0.22
        samples.append(Int16((i > n - gap ? 0 : wave * env) * 32767))
      }
    }
    var d = Data()
    func u32(_ x: Int) { withUnsafeBytes(of: UInt32(x).littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ x: Int) { withUnsafeBytes(of: UInt16(x).littleEndian) { d.append(contentsOf: $0) } }
    d.append(contentsOf: Array("RIFF".utf8)); u32(36 + samples.count * 2); d.append(contentsOf: Array("WAVEfmt ".utf8))
    u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16)
    d.append(contentsOf: Array("data".utf8)); u32(samples.count * 2)
    for s in samples { withUnsafeBytes(of: s.littleEndian) { d.append(contentsOf: $0) } }
    return d
  }

  // Playback, mixed with whatever is playing: the press runs with the app in the background, where an ambient session is
  // silenced. It is a short phrase, played over (never instead of) the user's own audio.
  // C-160: as this phone's own SOUND says (PLACES, ITS SETTINGS) -- off is silent; the boards' volume, full from 70
  // C-585 (the user, 2026-11-29: "animations appear but no sound", in no focus or silent mode): every press now leaves a
  // line in the App Group saying what happened -- which process played it, the phone's own volume, and each step's error
  // -- shown under This phone's widget in YOUR DEVICES, so a silent press says why. Each step is tried, never skipped.
  static func report(_ parts: [String]) {
    let f = DateFormatter(); f.dateFormat = "MMM d HH:mm:ss"
    Shared.defaults?.set(([f.string(from: Date())] + parts).joined(separator: " · "), forKey: "careSound")
  }
  static func play(_ kind: CareKind) {
    let inWidget = Bundle.main.bundlePath.hasSuffix(".appex")
    var said = [inWidget ? "played by the widget (iOS lets it make no sound)" : "played by the app", kind.rawValue]   // DRAFT
    guard let tune = tunes[kind] else { return }
    if Shared.snapshot?.sound == false { report(said + ["SOUND is off for this phone"]); return }   // DRAFT
    let session = AVAudioSession.sharedInstance()
    do { try session.setCategory(.playback, mode: .default, options: [.mixWithOthers]) } catch { said.append("category: \(error.localizedDescription)") }
    do { try session.setActive(true) } catch {
      said.append("session: \(error.localizedDescription)")
      Thread.sleep(forTimeInterval: 0.15)                      // once more: a session just handed over can refuse the first time
      do { try session.setActive(true) } catch { said.append("again: \(error.localizedDescription)") }
    }
    said.append("phone volume \(Int((session.outputVolume * 100).rounded()))%")
    // C-418: TRAIN sings its own song -- the part it is learning, as it knows it -- where the companion has given one
    let song = kind == .train ? Shared.snapshot?.song.flatMap { ownSong($0, edition: Shared.snapshot?.edition) } : nil
    let data = song ?? sampled(tune, root: dayRoot, edition: Shared.snapshot?.edition) ?? wav(tune, root: dayRoot)   // T-425
    do { player = try AVAudioPlayer(data: data) } catch { player = nil; said.append("player: \(error.localizedDescription)") }
    player?.volume = Float(min(1, Double(Shared.snapshot?.volume ?? 60) / 70))
    player?.prepareToPlay()
    let started = player?.play() ?? false
    length = player?.duration ?? Double(tune.reduce(0) { $0 + $1.1 }) / 1000
    said.append(started ? String(format: "playing %.1f s at %d%%", length, Int((player?.volume ?? 0) * 100)) : "did not start")
    if session.secondaryAudioShouldBeSilencedHint { said.append("another app asks for quiet") }
    report(said)
  }

  // The intent's process may end the moment perform() returns, so it waits for the phrase to finish first.
  static func finish() async {
    guard let p = player, p.isPlaying else { return }
    let left = max(0, length - p.currentTime)
    try? await Task.sleep(nanoseconds: UInt64(left * 1_000_000_000))
  }
}

@available(iOS 17.0, *)
struct FeedIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Feed your daemon"
  func perform() async throws -> some IntentResult { await care(.feed); return .result() }
}
@available(iOS 17.0, *)
struct WaterIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Give your daemon a drink"   // C-117, DRAFT
  func perform() async throws -> some IntentResult { await care(.water); return .result() }
}
@available(iOS 17.0, *)
struct TrainIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Train your daemon"
  func perform() async throws -> some IntentResult { await care(.train); return .result() }
}
@available(iOS 17.0, *)
struct SleepIntent: AudioPlaybackIntent {                     // C-114
  static var title: LocalizedStringResource = "Put your daemon to bed"
  func perform() async throws -> some IntentResult { await care(.sleep); return .result() }
}
@available(iOS 17.0, *)
struct WakeIntent: AudioPlaybackIntent {                      // C-301: no phrase -- the app's WAKE plays none either
  static var title: LocalizedStringResource = "Wake your daemon"   // DRAFT
  func perform() async throws -> some IntentResult { await care(.wake); return .result() }
}
// C-301: JOURNEY from the home screen -- the app opened, and told through the App Group which tab (the app reads "open" when
// it comes to the front: app/platform/widget.ts takeOpen). A Link would do in the medium and large widgets, not the small.
@available(iOS 17.0, *)
struct JourneyIntent: AppIntent {
  static var title: LocalizedStringResource = "Open JOURNEY"   // DRAFT
  static var openAppWhenRun: Bool = true
  func perform() async throws -> some IntentResult { Shared.defaults?.set("journey", forKey: "open"); return .result() }
}
