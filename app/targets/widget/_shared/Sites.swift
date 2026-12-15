// C-739 (the user, 2026-12-04): the widget's SITES. A chip at its top flips its four keys from the care to four sites and
// back (SITES / CARE); a site key opens the app on that site, near full screen; the fourth care key opens the place WIDGET
// SETTINGS names (JOURNEY unless chosen); and TRAIN turns to SLEEP at the hour set there. All of it is the app's
// WIDGET SETTINGS (app/state/widgetConfig.ts), handed over as one JSON in the App Group ("widgetConfig"); the rules that keep
// it whole are server/src/shared/places.ts's, and this reads it as it comes, falling back to the same defaults.
// In _shared/, compiled into the app as well as the widget: ModeIntent plays its figure, so it runs in the app's process.
import AppIntents
import AVFoundation
import WidgetKit

struct WidgetConfig: Codable {
  var sleepFrom: Int = 18
  var fourth: String = "tab:journey"
  var sites: [String] = ["site:gate", "site:blog", "site:eudaimonia", "site:engine"]
  var home: String = "tab:today"
  var lock: [String] = ["none", "none"]
  var lockTalk: Bool = false
  var sfx: Bool = true
  init() {}
  init(from d: Decoder) throws {
    let c = try d.container(keyedBy: CodingKeys.self), z = WidgetConfig()
    sleepFrom = (try? c.decode(Int.self, forKey: .sleepFrom)) ?? z.sleepFrom
    fourth = (try? c.decode(String.self, forKey: .fourth)) ?? z.fourth
    sites = (try? c.decode([String].self, forKey: .sites)) ?? z.sites
    home = (try? c.decode(String.self, forKey: .home)) ?? z.home
    lock = (try? c.decode([String].self, forKey: .lock)) ?? z.lock
    lockTalk = (try? c.decode(Bool.self, forKey: .lockTalk)) ?? z.lockTalk
    sfx = (try? c.decode(Bool.self, forKey: .sfx)) ?? z.sfx
  }
}

extension Shared {
  static var config: WidgetConfig {
    guard let s = string("widgetConfig"), let d = s.data(using: .utf8), let c = try? JSONDecoder().decode(WidgetConfig.self, from: d)
    else { return WidgetConfig() }
    return c
  }
  /// SITES or CARE, as the chip at the widget's top last left it
  static var sitesShown: Bool {
    get { string("widgetMode") == "sites" }
    set { defaults?.set(newValue ? "sites" : "care", forKey: "widgetMode") }
  }
}

/// a place as the widget draws it: a site's own pixel icon, or a tab's symbol, and its name for VoiceOver
enum Place {
  static func site(_ p: String) -> String? { p.hasPrefix("site:") ? String(p.dropFirst(5)) : nil }
  static func tab(_ p: String) -> String? { p.hasPrefix("tab:") ? String(p.dropFirst(4)) : nil }
  static let siteNames = ["gate": "THE GATE", "dashboard": "THE DASHBOARD", "eudaimonia": "EUDAIMONIA", "engine": "THE ENGINE ROOM", "hoard": "THE HOARD",
                          "blog": "THE BLOG", "downdrift": "DOWNDRIFT", "projects": "PROJECTS", "social": "SOCIAL"]
  static let tabSymbols = ["today": "sun.horizon.fill", "game": "gamecontroller.fill", "daemon": "pawprint.fill", "journey": "map.fill",
                           "library": "books.vertical.fill", "you": "person.fill", "places": "mappin.and.ellipse", "aether": "sparkles",
                           "settings": "gearshape.fill", "dev": "chevron.left.forwardslash.chevron.right"]
  static func symbol(_ p: String) -> String {
    if p == "talk" { return "waveform" }
    if let t = tab(p) { return tabSymbols[t] ?? "square.grid.2x2.fill" }
    return "circle.dashed"
  }
  static func name(_ p: String) -> String {
    if p == "talk" { return "TALK" }
    if let s = site(p) { return siteNames[s] ?? s.uppercased() }
    if let t = tab(p) { return t.uppercased() }
    return "NONE"
  }
}

// C-739: a figure of two or three notes as the chip flips -- the app's sound/jingles.ts "sites" and "care", on the day's
// note and the save's instrument as the care phrases are. SOUND EFFECTS off is silent.
enum Jingle {
  static let tunes: [String: [(Int, Int)]] = ["sites": [(0, 90), (4, 90), (7, 160)], "care": [(7, 90), (4, 90), (0, 160)]]
  static var player: AVAudioPlayer?
  static func play(_ name: String) {
    guard Shared.config.sfx, let tune = tunes[name] else { return }
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    try? session.setActive(true)
    let data = CareSound.sampled(tune, root: CareSound.dayRoot, edition: Shared.snapshot?.edition) ?? CareSound.wav(tune, root: CareSound.dayRoot)
    player = try? AVAudioPlayer(data: data)
    player?.volume = Float(min(1, Double(Shared.snapshot?.volume ?? 60) / 70))
    player?.play()
  }
}

/// SITES / CARE: the chip at the widget's top
@available(iOS 17.0, *)
struct ModeIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "Show sites or care"   // DRAFT
  func perform() async throws -> some IntentResult {
    Shared.sitesShown.toggle()
    WidgetCenter.shared.reloadAllTimelines()
    Jingle.play(Shared.sitesShown ? "sites" : "care")
    try? await Task.sleep(nanoseconds: 400_000_000)     // the figure under way; the app's background audio carries the rest
    return .result()
  }
}

/// a site, a tab or TALK: the app opened there (shell/sync.ts reads "open" as it comes forward)
@available(iOS 17.0, *)
struct PlaceIntent: AppIntent {
  static var title: LocalizedStringResource = "Open a place in DAEMONS"   // DRAFT
  static var openAppWhenRun: Bool = true
  @Parameter(title: "Place") var place: String
  init() { place = "tab:journey" }
  init(place: String) { self.place = place }
  func perform() async throws -> some IntentResult { Shared.defaults?.set(place, forKey: "open"); return .result() }
}
