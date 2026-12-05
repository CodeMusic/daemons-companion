// C-739 (the user, 2026-12-04; by multiple choice, "Two taps + TALK"): the lock screen. iOS gives a lock-screen widget one
// tap and nothing else, so there are two of them -- FIRST LOCK KEY and SECOND LOCK KEY -- each opening what WIDGET SETTINGS
// sets it to (a tab, a site, TALK, or NONE: the app as it was), and never the same place on both. Beside them, TALK, a
// lock-screen control (TalkControl). A key shows its place's icon; NONE shows the daemon.
import SwiftUI
import WidgetKit

struct LockEntry: TimelineEntry { let date: Date; let place: String; let png: String? }

struct LockProvider: TimelineProvider {
  let slot: Int
  func entry() -> LockEntry {
    let lock = Shared.config.lock
    return LockEntry(date: Date(), place: slot < lock.count ? lock[slot] : "none", png: Shared.snapshot?.png)
  }
  func placeholder(in context: Context) -> LockEntry { LockEntry(date: Date(), place: "none", png: nil) }
  func getSnapshot(in context: Context, completion: @escaping (LockEntry) -> Void) { completion(entry()) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<LockEntry>) -> Void) {
    completion(Timeline(entries: [entry()], policy: .after(Date().addingTimeInterval(6 * 3600))))
  }
}

struct LockKeyView: View {
  let e: LockEntry
  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      if let site = Place.site(e.place) {
        Image("site-\(site)").resizable().interpolation(.none).scaledToFit().padding(9).widgetAccentable()
      } else if e.place == "none" {
        if let png = e.png, let d = Data(base64Encoded: png), let ui = UIImage(data: d) {
          Image(uiImage: ui).resizable().interpolation(.none).scaledToFit().padding(5)
        } else {
          Image(systemName: "pawprint.fill").font(.system(size: 20, weight: .bold))
        }
      } else {
        Image(systemName: Place.symbol(e.place)).font(.system(size: 20, weight: .bold)).widgetAccentable()
      }
    }
    .widgetURL(URL(string: "daemons://open?to=\(e.place)"))
    .accessibilityLabel(e.place == "none" ? "Open DAEMONS" : "Open \(Place.name(e.place))")   // DRAFT
    .containerBackground(for: .widget) { Color.clear }
  }
}

struct LockKeyOne: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DaemonLockKeyOne", provider: LockProvider(slot: 0)) { LockKeyView(e: $0) }
      .configurationDisplayName("First lock key")   // DRAFT
      .description("Opens what WIDGET SETTINGS sets as the FIRST LOCK KEY: a tab, a site or TALK.")   // DRAFT
      .supportedFamilies([.accessoryCircular])
  }
}
struct LockKeyTwo: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "DaemonLockKeyTwo", provider: LockProvider(slot: 1)) { LockKeyView(e: $0) }
      .configurationDisplayName("Second lock key")   // DRAFT
      .description("Opens what WIDGET SETTINGS sets as the SECOND LOCK KEY: a tab, a site or TALK.")   // DRAFT
      .supportedFamilies([.accessoryCircular])
  }
}
