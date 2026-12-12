// C-100: what the widget shares with the app, and how it reaches the companion. The app writes the companion's
// address, its key, the way from away and the widget's own device id into the App Group (app/platform/widget.ts); the widget
// keeps what it last showed there too, so a home screen away from everything still shows the daemon.
import Foundation
import WidgetKit

let GROUP = "group.com.codemusic.daemonscompanion"
let KIND = "DaemonWidget"

// C-119: how it looks now, as the server describes it (server/src/damagotchi/expressions.ts). The picture comes already in its shade
// (/api/art?expression=); the widget draws the eye patches and the mark over it, and takes the pose's rest.
struct Expr: Codable {
  struct Pose: Codable { let dy: Double; let squash: Double; let still: Bool; let girth: Double? }   // C-266: girth, as it has been fed and trained
  struct Mark: Codable { let rows: [String]; let rgb: [Int] }
  struct Patch: Codable { let x: Double; let y: Double; let w: Double; let h: Double; let rgb: [Int] }
  let name: String; let pose: Pose; let mark: Mark?; let patch: [Patch]
}

// What the widget last drew: the carried daemon and its day, and its picture (a PNG, base64, as /api/art gives it).
struct Snapshot: Codable {
  var carries: Bool                 // false: the companion answered, and this widget carries no daemon
  var name: String = ""
  var level: Int = 0
  var word: String = ""
  var fed: Int = 0
  var watered: Int = 0
  var trained: Bool = false
  var tired: String = "awake"
  var cue: String? = nil
  var png: String? = nil
  var artKey: String? = nil
  var said: String? = nil           // the last button's answer ("Eaten.") -- shown until the next refresh
  var did: String? = nil            // C-113: which button that was (feed, water, train, or kept), for the daemon to answer
  var den: Den? = nil               // C-113: where it is drawn (server/src/damagotchi/dens.ts)
  var expr: Expr? = nil             // C-119: its expression
  var at: Date = Date()
  var sound: Bool? = nil            // C-160: this phone's own SOUND (PLACES, ITS SETTINGS): false is silent
  var volume: Int? = nil            //        and how loud, 0..100 as the boards have it (60 unless set)
  var edition: String? = nil        // T-425: the save's -- its instrument, the harp (CONTENT) or the flute (CONTEXT)
  var rest: Int? = nil              // C-279: how well it has slept, 0..100 (C-266's care.rest), for the moon
  var wakesAt: Date? = nil          // C-300: asleep -- when it would wake by itself, so the widget is drawn again then
  var sky: Sky? = nil               // C-312: what the aurora waits on (the book mended; both editions met)
  var song: SongSnap? = nil         // C-418: its own song, and the part it is learning -- TRAIN sings it
  var bubbles: [WBubble]? = nil     // C-803: what it says now and in the hours to come (Bubble.swift)
}

// C-418 (DAEMONS T-594): a daemon's own song as GET /api/daemon/song gives it -- where it stands (the share of its part
// learned, READY when that part is whole and it has a form to become, AT HOME when its bond would let it evolve here),
// the part it is learning ([MIDI, beats, the share it is learned at] a note), and how STATIC is made: a note not learned
// is its candidates in the key (steps along it from the note, the first kept longest), closing over `window` of the way.
// The same rule as server/src/damagotchi/ownsong.ts heardAt (and chordOf, SongMath.chord); change them together.
struct SongSnap: Codable {
  struct Part: Codable { let name: String; let bpm: Double; let tonic: Int; let minor: Bool; let notes: [[Double]]; let bass: [[Double]] }
  let species: Int; var share: Double; var ready: Bool; let atHome: Bool; var trainsToday: Int; let trainsADay: Int
  let part: Part?; let window: Double; let candidates: [Int]; let floor: Double
  // DAEMONS T-611: how a static note sounds -- a chord of the true note and the first `chord` candidates still kept, a
  // candidate `cents` a step out of tune (sharp above, flat below), the true note `trueCents` flat (nil from an older hub)
  var chord: Int? = nil; var cents: Double? = nil; var trueCents: Double? = nil
}
struct HeardNote { let midi: Int; let beats: Double; let at: Double; let sure: Double; let candidates: [Int] }
enum SongMath {
  static func heard(_ s: SongSnap, share: Double) -> [HeardNote] {
    guard let p = s.part else { return [] }
    let scale = p.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
    func inKey(_ m: Int) -> Bool { scale.contains(((m - p.tonic) % 12 + 12) % 12) }
    func step(_ m: Int, _ k: Int) -> Int {
      var n = m
      while !inKey(n) { n -= 1 }
      for _ in 0..<abs(k) { n += k > 0 ? 1 : -1; while !inKey(n) { n += k > 0 ? 1 : -1 } }
      return n
    }
    return p.notes.map { n in
      let midi = Int(n[0]), beats = n[1], at = n[2]
      if share >= at { return HeardNote(midi: midi, beats: beats, at: at, sure: 1, candidates: [midi]) }
      let near = max(0, min(1, (share - (at - s.window)) / s.window))
      let keep = Int((Double(s.candidates.count) * (1 - near)).rounded())
      return HeardNote(midi: midi, beats: beats, at: at, sure: near, candidates: [midi] + s.candidates.prefix(keep).map { step(midi, $0) })
    }
  }
  /// DAEMONS T-611: a static note as it sounds -- (MIDI with its cents, loudness against a learned note's), the true note
  /// first; server/src/damagotchi/ownsong.ts chordOf, the same.
  static func chord(_ s: SongSnap, _ n: HeardNote) -> [(Double, Double)] {
    let near = n.sure, cents = s.cents ?? 9
    var out = [(Double(n.midi) - (s.trueCents ?? 6) * (1 - near) / 100, (200 + 56 * near) / 256)]
    for (i, k) in s.candidates.prefix(min(n.candidates.count - 1, s.chord ?? 2)).enumerated() {
      out.append((Double(n.candidates[i + 1]) + (k > 0 ? 1 : -1) * cents * Double(abs(k)) * (1 - near) / 100, (64 + 96 * (1 - near)) / 256))
    }
    return out
  }
  // what one TRAIN is presumed to teach before the companion answers: a forty-second of its part, three a day, never past whole
  static func taught(_ s: SongSnap) -> Double {
    s.trainsToday < s.trainsADay && s.share < 1 ? min(1, s.share + 1.0 / Double(s.trainsADay * 14)) : s.share
  }
  static func seconds(_ p: SongSnap.Part) -> Double { p.notes.reduce(0) { $0 + $1[1] } * 60 / p.bpm }
  // a note's colours (SYNESTHESIA): C red, D orange, E yellow, F green, G blue, A indigo, B violet; a black key both sides'
  static let white: [Int: String] = [0: "#B8443E", 2: "#C9702E", 4: "#CFAE34", 5: "#3F9A55", 7: "#3474B0", 9: "#4D4BAE", 11: "#8A4CAE"]
  static func colours(_ midi: Int) -> [String] {
    let pc = (midi % 12 + 12) % 12
    if let c = white[pc] { return [c] }
    return [white[pc - 1] ?? "#888888", white[(pc + 1) % 12] ?? "#888888"]
  }
  static let binary = "#52F77B"
}

// C-312 (the user, 2026-11-10, by multiple choice: "Bands over its sky"): the aurora in the widget's night sky -- the den's
// rule to the bit (server/src/psyche/aurora.ts, itself the cartridge's daemons_aurora.c): THE UNITY BOOK mended, the game's night
// watch (20:00 to 5:00), and one night in three picked from the date. A widget cannot breathe, so its bands are drawn at
// the breath's middle. Every edge of it is the den's; nothing here is decided again.
struct Sky: Codable { let edition: String; let mended: Bool; let both: Bool }
enum Aurora {
  static let line = ["CONTENT": "#F7394A", "CONTEXT": "#52F77B"]
  static let bands = ["CONTENT": [255, 160, 64, 16, 0, 0], "CONTEXT": [96, 255, 160, 48, 16, 0]]
  static let conjugate = [255, 255, 176, 64, 16, 0]          // red in the top band, green below (C-306)
  static func dayNumber(_ y: Int, _ m: Int, _ d: Int) -> Int {
    let before = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    let yy = (y - 2000) & 0xFFFF
    var days = yy * 365 + (yy + 3) / 4 + before[(m - 1) % 12] + d - 1
    if m > 2 && yy % 4 == 0 { days += 1 }
    return days & 0xFFFF
  }
  static func night(_ date: Date) -> Int {
    let c = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
    let day = dayNumber(c.year!, c.month!, c.day!), minute = c.hour! * 60 + c.minute!
    return (minute < 12 * 60 ? day - 1 : day) & 0xFFFF
  }
  static func isLightNight(_ n: Int) -> Bool {
    var x = ((n & 0xFFFF) * 40503) % 65536
    x ^= x >> 7
    x = (x * 40503) % 65536
    return (x >> 8) % 3 == 0
  }
  static func shows(_ sky: Sky?, at date: Date) -> Bool {
    guard let sky, sky.mended else { return false }
    let h = Calendar.current.component(.hour, from: date)
    return (h >= 20 || h < 5) && isLightNight(night(date))
  }
  // each band top first: its colour and how strongly (0..1), at the breath's middle -- aurora.ts auroraWeight(band, 0.5)
  static func sky(_ sky: Sky) -> [(String, Double)] {
    let e = sky.edition == "CONTEXT" ? "CONTEXT" : "CONTENT"
    let ws = sky.both ? conjugate : bands[e]!
    return ws.enumerated().map { i, w in
      (sky.both ? (i < 1 ? line["CONTENT"]! : line["CONTEXT"]!) : line[e]!, Double((72 + 128 * 96 / 255) * w / 255) / 256)
    }
  }
}

// C-301: the watches of the day the care key turns on -- server/src/damagotchi/life.ts DUSK and DAWN (context.ts watchOf)
// C-739: dusk is now the hour WIDGET SETTINGS sets (SLEEP FROM, 18 unless chosen)
let DAWN_HOUR = 5
var DUSK_HOUR: Int { Shared.config.sleepFrom }
func isNight(_ d: Date) -> Bool { let h = Calendar.current.component(.hour, from: d); return h >= DUSK_HOUR || h < DAWN_HOUR }
// the next dusk or dawn after this moment -- when the care key would change by itself
func nextTurn(after d: Date) -> Date {
  let cal = Calendar.current
  // C-312: and 20:00, when a night of light begins
  let turns = [DAWN_HOUR, DUSK_HOUR, 20].compactMap { cal.nextDate(after: d, matching: DateComponents(hour: $0, minute: 0), matchingPolicy: .nextTime) }
  return turns.min() ?? d.addingTimeInterval(3600)
}
func isoDate(_ s: String?) -> Date? {
  guard let s else { return nil }
  let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return f.date(from: s) ?? ISO8601DateFormatter().date(from: s)
}

// Read if it can be, and never a reason to refuse the rest of an answer
struct Lenient<T: Decodable>: Decodable {
  let value: T?
  init(from d: Decoder) throws { value = try? T(from: d) }
}
// The day's life, as GET /api/daemon/life and POST /api/daemon/<care> answer (server/src/damagotchi/life.ts)
struct Life: Decodable {
  struct Count: Decodable { let today: Int; let due: Int }
  let word: String; let fed: Count; let watered: Count; let trained: Bool; let tired: String; let cue: String?
  let level: Int?
  struct Care: Decodable { let rest: Int }   // C-279: the rest of C-266's care is not drawn here
  let care: Care?
  let wakesAt: String?                       // C-300
  let expression: Lenient<Expr>?             // C-682: how it looks now, so a press that wakes it opens its eyes
  struct Song: Decodable { let share: Double; let ready: Bool; let trainsToday: Int }
  let song: Song?                            // C-418: where its song stands after a TRAIN
}
// The part of GET /api/device/state the widget draws
struct DeviceState: Decodable {
  struct Daemon: Decodable { let slot: Int; let name: String; let nickname: String; let level: Int; let artKey: String; let life: Life
                         let den: Den?; let expression: Expr? }
  let daemon: Daemon?
  struct Hearing: Decodable { let sound: Bool?; let volume: Int? }
  let settings: Hearing?            // C-160: its own over every device's
  let edition: String?              // T-425: the save's edition
  let sky: Sky?                     // C-312: the aurora's
}
struct Art: Decodable { let png: String }

enum Shared {
  static let defaults = UserDefaults(suiteName: GROUP)
  static func string(_ key: String) -> String? {
    guard let v = defaults?.string(forKey: key), !v.isEmpty else { return nil }
    return v
  }
  static var paired: Bool { alone || (string("server") != nil && string("token") != nil && string("device") != nil) }
  // C-111: the phone hosting on its own -- no companion to ask; the app draws the widget (app/platform/widget.ts, drawAlone)
  static var alone: Bool { string("alone") == "1" && string("device") != nil }

  static var snapshot: Snapshot? {
    get { defaults?.data(forKey: "snapshot").flatMap { try? JSONDecoder().decode(Snapshot.self, from: $0) } }
    set { defaults?.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "snapshot") }
  }

  // C-111: the snapshot the app drew, and every button pressed since, counted on top until the app tends the daemon
  // with them (the queue below) and draws it again.
  static var alonePicture: Snapshot? {
    guard let s = string("aloneSnapshot").flatMap({ try? JSONDecoder().decode(Snapshot.self, from: Data($0.utf8)) }) else { return nil }
    let iso = ISO8601DateFormatter()
    return countedOn(aged(s), kept.filter { (($0["at"] as? String).flatMap(iso.date(from:)).map { $0 > s.at }) ?? true })
  }

  // C-122: presses still kept counted on top of what the companion said, by the same rule as the press -- tended, it wakes
  // -- without becoming the last press shown
  static func countedOn(_ snap: Snapshot, _ presses: [[String: Any]]) -> Snapshot {
    var s = snap
    let at = s.at, said = s.said, did = s.did
    for k in presses {
      guard let kind = kindOf(k) else { continue }
      let when = isoDate(k["at"] as? String) ?? Date()
      if Calendar.current.isDateInToday(when) { presume(kind, &s, at: when) }
      else if kind != .sleep { rouse(&s) }                    // C-584: yesterday's meal is not today's; it was still tended
      else if wakesBy(when) > Date() { lieDown(&s, at: when) }
    }
    s.at = at; s.said = said; s.did = did
    if s.tired == "asleep", let w = s.wakesAt, w <= Date() { rouse(&s) }
    return s
  }
  // C-682: what was last heard, as it stands now -- a widget out of reach since yesterday does not show yesterday's meals,
  // nor a nap that has ended
  static func aged(_ snap: Snapshot, now: Date = Date()) -> Snapshot {
    var s = snap
    if s.tired == "asleep", let w = s.wakesAt, w <= now { rouse(&s) }
    if s.carries, !Calendar.current.isDate(s.at, inSameDayAs: now) {
      s.fed = 0; s.watered = 0; s.trained = false; s.cue = nil; s.said = nil; s.song?.trainsToday = 0
      s.at = now                                              // today's from here: pressed after this, it is not cleared again
    }
    return s
  }
  static func kindOf(_ k: [String: Any]) -> CareKind? {
    guard let path = k["path"] as? String, path.hasPrefix("/api/daemon/") else { return nil }
    return CareKind(rawValue: String(path.dropFirst("/api/daemon/".count)))
  }

  static var kept: [[String: Any]] {
    (string("queue").flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) } as? [[String: Any]]) ?? []
  }
  static func setKept(_ q: [[String: Any]]) {
    if q.isEmpty { defaults?.removeObject(forKey: "queue") }
    else if let d = try? JSONSerialization.data(withJSONObject: q) { defaults?.set(String(decoding: d, as: UTF8.self), forKey: "queue") }
  }

  // C-87: every press is kept, and sent from here (Companion.sendKept) or by the app when it next reaches home. C-738: each
  // carries its own id, so the one sent is the one taken off, even while another press is being added.
  static func keep(_ care: String) {
    setKept(kept + [["path": "/api/daemon/\(care)", "at": ISO8601DateFormatter().string(from: Date()), "id": UUID().uuidString]])
  }
  static func sent(_ k: [String: Any]) {
    func same(_ a: [String: Any]) -> Bool {
      if let x = a["id"] as? String, let y = k["id"] as? String { return x == y }
      return a["path"] as? String == k["path"] as? String && a["at"] as? String == k["at"] as? String   // the app's keepForLater has no id
    }
    setKept(kept.filter { !same($0) })
  }

  // C-738: one sender at a time across the widget, the app's intent and the app (platform/widget.ts sendWidgetKept reads
  // it too), so a press is not sent twice. A lease, not a lock: a sender that dies lets it lapse in a minute.
  static func claimSending() -> Bool {
    let iso = ISO8601DateFormatter()
    if let t = string("sending").flatMap(iso.date(from:)), Date().timeIntervalSince(t) < 60 { return false }
    defaults?.set(iso.string(from: Date()), forKey: "sending")
    return true
  }
  static func releaseSending() { defaults?.removeObject(forKey: "sending") }

  // C-738: the companion's answer to a press sent, over what is drawn: its counts, with any press still kept on top
  static func correct(with l: Life) {
    guard var now = snapshot.map({ aged($0) }), now.carries else { return }
    now.word = l.word; now.fed = l.fed.today; now.watered = l.watered.today; now.trained = l.trained; now.tired = l.tired
    now.cue = l.cue; now.wakesAt = isoDate(l.wakesAt)   // C-300
    if let e = l.expression?.value { now.expr = e }    // C-682
    if let r = l.care?.rest { now.rest = r }           // C-279
    if let lv = l.level { now.level = lv }
    if let g = l.song, now.song != nil {               // C-418: where its song stands, now the companion has taught it
      now.song?.share = g.share; now.song?.ready = g.ready; now.song?.trainsToday = g.trainsToday
    }
    snapshot = countedOn(now, kept)
  }
}

struct Unreachable: Error {}

// The app's own way (App.tsx, apiLive): home first, briefly, then the way from away -- which carries the request as
// JSON {method, path, body} to the user's relay. Every request names this widget as its device (?device=).
enum Companion {
  // C-738: `quick` for what the widget only reads, inside the few seconds iOS gives it to draw: shorter waits and no second
  // try at home. A press is never sent quick -- one given up on that had in fact arrived would be sent, and counted, twice.
  // C-738: `press` is a kept press's own id, sent with it, so the companion counts it once even when it is sent again.
  // C-584: `at`, when it was pressed, so one sent late counts for when it was made.
  static func call<T: Decodable>(_ path: String, post: Bool = false, quick: Bool = false, press: String? = nil, at: String? = nil,
                                 body extra: [String: String] = [:]) async throws -> T {   // C-803: {id} for a bubble
    guard let server = Shared.string("server"), let token = Shared.string("token"), let device = Shared.string("device"),
          let homeURL = URL(string: server + path + (path.contains("?") ? "&" : "?") + "device=\(device)")
    else { throw Unreachable() }
    let full = path + (path.contains("?") ? "&" : "?") + "device=\(device)"
    var sent: [String: Any] = [:]
    if let press { sent["press"] = press; if let at { sent["at"] = at } }
    for (k, v) in extra { sent[k] = v }
    let wait: Double = Shared.string("away") == nil ? (quick ? 4 : 8) : (quick ? 2 : 2.5)
    var home = URLRequest(url: homeURL, timeoutInterval: wait)
    home.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
    if post {
      home.httpMethod = "POST"; home.httpBody = try JSONSerialization.data(withJSONObject: sent)
      home.setValue("application/json", forHTTPHeaderField: "content-type")
    }
    if let (data, r) = try? await URLSession.shared.data(for: home), let h = r as? HTTPURLResponse, h.statusCode == 200 {
      return try JSONDecoder().decode(T.self, from: data)
    }
    guard let away = Shared.string("away"), let url = URL(string: away) else { throw Unreachable() }
    // C-109: at home a slow answer (the .local name looked up) can miss home's short wait, and the relay cannot reach
    // the companion from there either -- so when the relay fails, home is asked once more, in full
    func homeAgain() async throws -> T {
      if quick { throw Unreachable() }
      home.timeoutInterval = 8
      guard let (data, r) = try? await URLSession.shared.data(for: home), let h = r as? HTTPURLResponse, h.statusCode == 200
      else { throw Unreachable() }
      return try JSONDecoder().decode(T.self, from: data)
    }
    var relay = URLRequest(url: url, timeoutInterval: quick ? 6 : 20)
    relay.httpMethod = "POST"
    relay.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
    relay.setValue("application/json", forHTTPHeaderField: "content-type")
    var body: [String: Any] = ["method": post ? "POST" : "GET", "path": full]
    if post { body["body"] = sent }
    relay.httpBody = try JSONSerialization.data(withJSONObject: body)
    guard let (data, r) = try? await URLSession.shared.data(for: relay), let h = r as? HTTPURLResponse, h.statusCode == 200
    else { return try await homeAgain() }
    return try JSONDecoder().decode(T.self, from: data)
  }

  // C-122: presses kept while the companion was out of reach are sent by the widget itself the next time it asks, in
  // order, so it does not wait for the app to be opened -- the ones that still do not go through stay kept.
  // C-738: oldest first, each taken off as the companion takes it, each answer laid over what is drawn; the first that does
  // not go through stops it, and it and those after stay kept. One sender at a time (Shared.claimSending).
  static func sendKept() async {
    guard !Shared.kept.isEmpty, Shared.claimSending() else { return }
    defer { Shared.releaseSending() }
    while let k = Shared.kept.first {
      guard let path = k["path"] as? String, Shared.kindOf(k) != nil else { Shared.sent(k); continue }   // nothing a widget sends
      do { let l: Life = try await call(path, post: true, press: k["id"] as? String, at: k["at"] as? String); Shared.sent(k); Shared.correct(with: l) } catch { break }
    }
  }

  // C-738: the kept presses sent straight after a press, with the time iOS grants work that must finish -- the intent's
  // process may be let go the moment it returns. Whatever is not sent stays kept for the next refresh, or the app.
  static func sendSoon() {
    ProcessInfo.processInfo.performExpiringActivity(withReason: "DAEMONS: the care sent to the companion") { expired in
      guard !expired else { return }
      let done = DispatchSemaphore(value: 0)
      Task.detached {
        await sendKept()
        await relook()
        WidgetCenter.shared.reloadAllTimelines()
        done.signal()
      }
      done.wait()
    }
  }

  // C-682: the picture is shaded for its expression; one that changed with a press is asked for again -- for the daemon the
  // companion says is here now, by the slot it is in now
  static func relook() async {
    guard let s = Shared.snapshot, s.carries, let key = s.artKey, let look = s.expr?.name,
          let cut = key.lastIndex(of: "/"), key[key.index(after: cut)...] != look else { return }
    let st: DeviceState? = await fetched("/api/device/state")
    guard let d = st?.daemon, d.artKey == key[..<cut], d.expression?.name == look else { return }
    let art: Art? = await fetched("/api/art?party=\(d.slot)" + (look == "awake" ? "" : "&expression=\(look)"))
    if let png = art?.png, var now = Shared.snapshot, now.artKey == key, now.expr?.name == look {
      now.png = png; now.artKey = "\(key[..<cut])/\(look)"; Shared.snapshot = now
    }
  }

  static func fetched<T: Decodable>(_ path: String?) async -> T? {
    guard let path else { return nil }
    return try? await call(path, quick: true)
  }

  // The daemon this widget carries, its day and its picture -- the picture fetched again only when its art would change.
  // C-738: read quick, the picture and the song together, so it is drawn inside the time iOS gives a widget; and a press
  // made while it was asking is newer than its answer, so the answer never overwrites it.
  static func refresh() async -> Snapshot? {
    guard Shared.paired else { return nil }
    if Shared.alone { let s = Shared.alonePicture; Shared.snapshot = s; return s }   // C-111: nothing to ask
    await sendKept()
    let asked = Date()
    do {
      let st: DeviceState = try await call("/api/device/state", quick: true)
      guard let d = st.daemon else { let s = Snapshot(carries: false); Shared.snapshot = s; return s }
      let old = Shared.snapshot
      let look = d.expression?.name ?? "awake", key = "\(d.artKey)/\(look)"     // C-119: its picture in its expression's shade
      let png = old?.artKey == key ? old?.png : nil
      async let art: Art? = fetched(png != nil ? nil : "/api/art?party=\(d.slot)" + (look == "awake" ? "" : "&expression=\(look)"))
      async let song: SongSnap? = fetched("/api/daemon/song")   // C-418: an older companion has none, and TRAIN hops as before
      async let said: BubbleAnswer? = fetched("/api/daemon/bubble")   // C-803: an older companion has none: no bubbles
      var s = Snapshot(carries: true, name: d.nickname.isEmpty ? d.name : d.nickname, level: d.level, word: d.life.word,
                       fed: d.life.fed.today, watered: d.life.watered.today, trained: d.life.trained, tired: d.life.tired,
                       cue: d.life.cue, png: png, artKey: key, said: nil, den: d.den, expr: d.expression, at: Date(),
                       sound: st.settings?.sound, volume: st.settings?.volume, edition: st.edition, rest: d.life.care?.rest,
                       wakesAt: isoDate(d.life.wakesAt), sky: st.sky)
      if s.png == nil { s.png = await art?.png }
      s.song = await song
      if let b = await said { s.bubbles = (b.now.map { [$0] } ?? []) + b.next } else { s.bubbles = old?.bubbles }
      if let now = Shared.snapshot, now.said != nil, now.at > asked { return now }   // pressed meanwhile: the press stands
      s = Shared.countedOn(s, Shared.kept)                   // presses the companion has not had yet, still counted
      Shared.snapshot = s
      return s
    } catch {
      return Shared.snapshot.map { Shared.aged($0) }           // C-682: out of reach
    }
  }
}
