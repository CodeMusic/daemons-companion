// C-739 (the user, 2026-12-04): TALK from the lock screen. Its control (TalkControl.swift) runs TalkIntent. With TALK ON THE
// LOCK SCREEN off (WIDGET SETTINGS), or before iOS 18, the app opens on TALK's wave (shared/ui/TalkWave.tsx). With it on
// (BETA, iOS 18), the daemon listens and answers right here, unlocked or not: a Live Activity shows LISTENING, THINKING
// and its answer while the recording, the hub's ear and mind, and its voice run in the app's process (an
// AudioRecordingIntent may record in the background only while its Live Activity is up). The hub keeps the conversation
// (its talk history), so the next TALK carries on from this one, and in the daemon's CHAT (C-795: `turn`). A first word that asks for something to be made or opened
// ("paint ...", "sing about ...", "open ...", "dream ...") is kept for the app, which does it the next time it opens.
// In _shared/: compiled into the app, where the intent runs, and the widget, which draws the activity.
import ActivityKit
import AppIntents
import AVFoundation
import Foundation

struct TalkAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var stage: String          // listening, thinking, answering, done, failed
    var words: String          // what was heard, then the answer, or why it failed
  }
  var name: String
}

/// TALK, from the lock screen's control. With TALK ON THE LOCK SCREEN on (BETA), heard and answered right here; with it
/// off, the app is asked to come forward (unlocked first) on TALK's wave -- from iOS 26, where an intent may ask that; on
/// iOS 18 to 25 there is no way for it to, so it talks here either way.
@available(iOS 18.0, *)
struct TalkIntent: AudioRecordingIntent {
  static var title: LocalizedStringResource = "Talk with your daemon"   // DRAFT
  static var description = IntentDescription("Opens DAEMONS listening, or, with TALK ON THE LOCK SCREEN on, listens and answers right there.")   // DRAFT
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
  func perform() async throws -> some IntentResult {
    let here = Shared.config.lockTalk && Shared.paired && !Shared.alone
    if !here, #available(iOS 26.0, *) {
      Shared.defaults?.set("talk", forKey: "open")
      try await continueInForeground(nil, alwaysConfirm: false)
      return .result()
    }
    await LockTalk.run()
    return .result()
  }
}

@available(iOS 18.0, *)
enum LockTalk {
  static let QUIET_DB: Float = -38            // under this, a moment is quiet
  static let ENOUGH_QUIET = 1.2, MOST = 30.0, FIRST_WORD = 8.0   // seconds

  static func run() async {
    let name = Shared.snapshot?.name.isEmpty == false ? Shared.snapshot!.name : "Your daemon"
    guard Shared.paired, !Shared.alone else { return }
    let activity = try? Activity.request(attributes: TalkAttributes(name: name),
                                         content: .init(state: .init(stage: "listening", words: ""), staleDate: nil))
    func show(_ stage: String, _ words: String) async {
      await activity?.update(.init(state: .init(stage: stage, words: words), staleDate: nil))
    }
    func end(_ stage: String, _ words: String) async {
      await activity?.end(.init(state: .init(stage: stage, words: words), staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(12)))
    }
    guard let clip = await record() else { return await end("failed", "Nothing was heard.") }   // DRAFT
    await show("thinking", "")
    let audio = clip.base64EncodedString()
    // heard first, so a first word that asks for something is done by the app, not answered as talk
    if let h: Heard = try? await post("/api/ai/hear", ["audioBase64": audio, "audioMime": "audio/mp4"]), let heard = h.heard, !heard.isEmpty {
      if asks(heard) {
        Shared.defaults?.set(heard, forKey: "pendingCommand")
        return await end("done", "“\(heard)” — open DAEMONS and it is done.")   // DRAFT
      }
      await show("thinking", "“\(heard)”")
      return await answer(["text": heard], end: end, show: show)
    }
    await answer(["audioBase64": audio, "audioMime": "audio/mp4"], end: end, show: show)
  }

  struct Heard: Decodable { let heard: String?; let error: String? }
  struct Said: Decodable { let heard: String?; let answer: String?; let audioBase64: String?; let error: String? }

  static func answer(_ body: [String: Any], end: (String, String) async -> Void, show: (String, String) async -> Void) async {
    // C-795: one id for this turn, in every try of it (post: home, then the way from away), so the hub keeps it once
    var body = body
    body["turn"] = UUID().uuidString.lowercased()
    guard let r: Said = try? await post("/api/ai/talk", body), let a = r.answer, !a.isEmpty
    else { return await end("failed", "The hub did not answer. Open DAEMONS to talk there.") }   // DRAFT
    await show("answering", a)
    if let v = r.audioBase64, let d = Data(base64Encoded: v) { await play(d) }
    await end("done", a)
  }

  /// the first words that ask for something (server/src/shared/voicecommands.ts decides exactly, in the app)
  static func asks(_ heard: String) -> Bool {
    let w = heard.lowercased().replacingOccurrences(of: "[^a-z ]", with: " ", options: .regularExpression)
      .split(separator: " ").map(String.init)
    guard let first = w.first, w.count > 1 else { return false }
    if ["paint", "draw", "open", "dream"].contains(first) { return true }
    return first == "sing" && (w.contains("about") || w[1] == "along" || (w.count > 2 && w[1] == "your" && w[2] == "song"))
  }

  /// recorded until a breath of quiet after speaking (or the most allowed); nil if nothing was said at all
  static func record() async -> Data? {
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(.playAndRecord, mode: .spokenAudio, options: [.defaultToSpeaker, .allowBluetooth])
      try session.setActive(true)
    } catch { return nil }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("locktalk.m4a")
    try? FileManager.default.removeItem(at: url)
    let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 22050, AVNumberOfChannelsKey: 1,
                                   AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue]
    guard let rec = try? AVAudioRecorder(url: url, settings: settings) else { return nil }
    rec.isMeteringEnabled = true
    guard rec.record() else { return nil }
    let t0 = Date()
    var spoke = false, quietSince: Date? = nil
    while true {
      try? await Task.sleep(nanoseconds: 100_000_000)
      rec.updateMeters()
      let loud = rec.averagePower(forChannel: 0) > QUIET_DB, now = Date()
      if loud { spoke = true; quietSince = nil } else if quietSince == nil { quietSince = now }
      if spoke, let q = quietSince, now.timeIntervalSince(q) >= ENOUGH_QUIET { break }
      if !spoke && now.timeIntervalSince(t0) >= FIRST_WORD { break }
      if now.timeIntervalSince(t0) >= MOST { break }
    }
    rec.stop()
    try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    return spoke ? try? Data(contentsOf: url) : nil
  }

  static var player: AVAudioPlayer?
  static func play(_ d: Data) async {
    player = try? AVAudioPlayer(data: d)
    guard let p = player, p.play() else { return }
    try? await Task.sleep(nanoseconds: UInt64((p.duration + 0.3) * 1_000_000_000))
  }

  /// as Companion.call reaches the hub -- home first, then the way from away -- with a body, and a talk's patience
  static func post<T: Decodable>(_ path: String, _ body: [String: Any]) async throws -> T {
    guard let server = Shared.string("server"), let token = Shared.string("token"), let device = Shared.string("device")
    else { throw Unreachable() }
    let full = path + "?device=\(device)"
    let json = try JSONSerialization.data(withJSONObject: body)
    if let u = URL(string: server + full) {
      var home = URLRequest(url: u, timeoutInterval: Shared.string("away") == nil ? 60 : 4)
      home.httpMethod = "POST"; home.httpBody = json
      home.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
      home.setValue("application/json", forHTTPHeaderField: "content-type")
      if let (data, r) = try? await URLSession.shared.data(for: home), let h = r as? HTTPURLResponse, h.statusCode == 200 {
        return try JSONDecoder().decode(T.self, from: data)
      }
    }
    guard let away = Shared.string("away"), let url = URL(string: away) else { throw Unreachable() }
    var relay = URLRequest(url: url, timeoutInterval: 60)
    relay.httpMethod = "POST"
    relay.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
    relay.setValue("application/json", forHTTPHeaderField: "content-type")
    relay.httpBody = try JSONSerialization.data(withJSONObject: ["method": "POST", "path": full, "body": body])
    guard let (data, r) = try? await URLSession.shared.data(for: relay), let h = r as? HTTPURLResponse, h.statusCode == 200 else { throw Unreachable() }
    return try JSONDecoder().decode(T.self, from: data)
  }
}
