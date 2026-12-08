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
  var said: String { switch self { case .feed: "Eaten."; case .water: "Drank."; case .train: "Learned."; case .sleep: "Asleep."; case .wake: "Awake." } }   // DRAFT
  // C-682: pressed past the day's own -- it still counts as time together, and says the day's are had
  var again: String { switch self { case .feed: "Eaten. It is full for today."; case .water: "Drank. That is plenty for today."; case .train: "Learned again."; default: said } }   // DRAFT
}

// When it would wake by itself -- server/src/damagotchi/life.ts wakesBy: noon after a night's sleep, an hour and a half after a nap
func wakesBy(_ slept: Date) -> Date {
  let cal = Calendar.current, h = cal.component(.hour, from: slept)
  guard h >= 18 || h < 6 else { return slept.addingTimeInterval(90 * 60) }
  let day = h >= 6 ? cal.date(byAdding: .day, value: 1, to: slept) ?? slept : slept
  return cal.date(bySettingHour: 12, minute: 0, second: 0, of: day) ?? slept
}
// C-682: up, or lying down, in all the widget draws -- its word and its face too. The expression it last had is let go (it
// kept its eyes shut and a Z over it after WAKE) until the companion's answer brings the new one.
func rouse(_ s: inout Snapshot, to tired: String = "awake") {
  guard s.tired == "asleep" else { return }
  s.tired = tired; s.word = tired == "drowsy" ? "sleepy" : "awake"; s.wakesAt = nil; s.expr = nil   // DRAFT
}
func lieDown(_ s: inout Snapshot, at: Date) { s.tired = "asleep"; s.word = "asleep"; s.wakesAt = wakesBy(at); s.expr = nil }

// What the press does to the day, assumed before anyone answers -- the same rule the phone alone has always used (C-111)
func presume(_ kind: CareKind, _ s: inout Snapshot, at: Date = Date()) {
  let full = kind == .feed ? s.fed >= 3 : kind == .water ? s.watered >= 3 : kind == .train && s.trained   // C-682
  switch kind {
  case .feed: s.fed = min(3, s.fed + 1); rouse(&s)   // tended, it wakes (C-114)
  case .water: s.watered = min(3, s.watered + 1); rouse(&s)
  case .train: s.trained = true; rouse(&s)
  case .sleep: lieDown(&s, at: at)
  case .wake: rouse(&s, to: isNight(at) ? "drowsy" : "awake")
  }
  s.said = full ? kind.again : kind.said; s.did = kind.rawValue; s.at = Date()
}

// C-738 (the user, 2026-12-04: "mom likes to use it and u hit it and... sometimes it doesnt respond"): the press answers at
// once. iOS redraws an interactive widget for certain only when the button's intent returns, and this one used to wait
// for the companion first (half a minute and more, away from home) and then for the whole phrase. Now the press is kept
// before anything else -- so it is never lost, even before the widget has drawn a daemon -- counted on screen, its phrase
// started, and the intent returns; the kept presses are sent after it (Companion.sendSoon), and the companion's answer
// corrects the counts and redraws it (Shared.correct). The phrase plays on under the app's background audio.
func care(_ kind: CareKind) async {
  guard Shared.paired else { return }
  Shared.keep(kind.rawValue)                         // C-87: kept first, sent after -- nothing lost
  if var s = Shared.snapshot.map({ Shared.aged($0) }), s.carries { presume(kind, &s); Shared.snapshot = s }
  WidgetCenter.shared.reloadAllTimelines()          // drawn now, not after the companion answers
  CareSound.play(kind)
  if !Shared.alone { Companion.sendSoon() }          // C-111: alone, the app tends it with the kept presses when it opens
  await CareSound.finish(atMost: 1.5)                // long enough for the phrase to be under way; it plays on after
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
  // learned sung clear; a note not yet learned a CHORD of it and its nearest candidates in the key, out of tune and
  // coming into tune as it closes (DAEMONS T-611; SongMath.chord); the part's bass under it, softly. Notes may sound
  // together, so each is mixed in at its own start.
  static func ownSong(_ s: SongSnap, edition: String?) -> Data? {
    guard let p = s.part, let ins = Instruments.all.first(where: { $0.edition == edition }) ?? Instruments.all.first,
          let pcm = samples(ins), pcm.count > 1 else { return nil }
    let rate = 22050, beat = 60 / p.bpm
    var notes: [(Double, Double, Double, Double)] = [], t = 0.0
    for n in SongMath.heard(s, share: s.share) {
      let held = n.beats * beat * 0.95
      if n.sure >= 1 { notes.append((Double(n.midi), t, held, 0.8)) } else {
        for (m, loud) in SongMath.chord(s, n) { notes.append((m, t, held, 0.8 * loud)) }
      }
      t += n.beats * beat
    }
    t = 0
    for b in p.bass { notes.append((b[0], t, b[1] * beat * 0.9, 0.22 + 0.25 * s.share)); t += b[1] * beat }
    let rel = rate * ins.releaseMs / 1000
    let att = max(1, rate * ins.attackMs / 1000), dec = max(1, rate * ins.decayMs / 1000)
    let loops = ins.loopStart >= 0 && ins.loopEnd > ins.loopStart + 1 && ins.loopEnd <= pcm.count
    let end = notes.map { $0.1 + $0.2 }.max() ?? 0
    var mix = [Double](repeating: 0, count: Int(end * Double(rate)) + rel + 1)
    for (midi, at, dur, vel) in notes {
      let start = Int(at * Double(rate)), held = Int(dur * Double(rate))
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
  // C-738: at most `most` seconds -- the intent returns then, so the widget is redrawn, and the app's background audio
  // (expo-audio's UIBackgroundModes) carries the rest of the phrase
  static func finish(atMost most: Double = .infinity) async {
    guard let p = player, p.isPlaying else { return }
    let left = min(most, max(0, length - p.currentTime))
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
  static var title: LocalizedStringResource = "Help your daemon learn"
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
