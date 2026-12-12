// C-100: a daemon on the home screen. The widget is a device of its own (`iphone-widget-xxxxxx`, app/platform/widget.ts): the
// daemon it hosts is chosen under DEVICE > YOUR DEVICES like any board's, and its three buttons tend it from here.
// C-113: it lives in its den (Den.swift), large, and alive as it is on the boards -- it wanders the den through the hour
// and faces the way it goes, sleeps where it stopped, and answers a button with a hop. The day is pips, not a sentence.
// Small, medium and large on the home screen; two on the lock screen. Every word on it is DRAFT.
import AppIntents
import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
  var date: Date
  let snapshot: Snapshot?
  let paired: Bool
  var spot: Double = 0.5      // C-113: where in the den it stands, 0 (left) to 1 (right)
  var facesRight = false      // the game's front sprites face left; facing right is the sprite mirrored
  var hop = false             // a button was just pressed
  var serving: Int? = nil     // C-302: what FEED or DRINK gave, eaten to this stage (0 full ... 3 empty); nil, nothing there
  var served = true           // false: the empty one fading away
  var sung: Double? = nil     // C-418: TRAIN -- how far into the part it is learning it has sung, in seconds
  var back: Double? = nil     //        then how far back the error has come, 0..1
  var bubble: WBubble? = nil  // C-803: what it is saying now (Bubble.swift)
  var popped = 0              //        how many of its symbols have popped in
  var glow = false            //        a 📣's glow, on and off
}

// C-803: the hour's entries with its bubbles laid in -- each comes, pops its symbols one by one, glows, and goes on time.
// While one shows, the daemon stands in the den's left third turned to it (on the right), and hops once as it looks up.
func withBubbles(_ base: [Entry], _ s: Snapshot?, from start: Date, until end: Date) -> [Entry] {
  guard let first = base.first else { return base }
  let times = Set(base.map(\.date) + Bubbles.edges(s, from: start, until: end)).sorted()
  var out: [Entry] = []
  for t in times {
    var e = base.last(where: { $0.date <= t }) ?? first
    e.date = t
    if let b = Bubbles.showing(s, at: t) {
      e.bubble = b
      e.popped = Bubbles.popped(b, at: t)
      if s?.tired != "asleep" {
        e.spot = 0.2; e.facesRight = true
        e.hop = e.hop || abs(t.timeIntervalSince(b.fromDate)) < 0.01
      }
      if b.kind == "announce" { e.glow = Int((t.timeIntervalSince(b.fromDate) - 1.2) / 0.9) % 2 == 1 || t.timeIntervalSince(b.fromDate) > 9 }
    }
    out.append(e)
  }
  return out
}

// C-113: the hour's wandering, as timeline entries. Each stop is a few minutes long and it turns to face the way it went;
// asleep, it stays where it is. The walk is seeded by the hour, so a refresh mid-walk does not jump it elsewhere.
func wander(_ s: Snapshot?, paired: Bool, from start: Date, until end: Date, react: Bool) -> [Entry] {
  var r = Scatter("\(Int(start.timeIntervalSince1970 / 3600))")
  var spot = 0.3 + 0.4 * r.next(), entries: [Entry] = []
  let still = s?.tired == "asleep"
  if react, s?.did == "train", let song = s?.song, let part = song.part {
    // C-418: TRAIN sings -- the part it is learning, a note at a time out of its mouth (an entry every half second or
    // so, SwiftUI moving the notes between them), then the error carried back as green binary (OwnSong.swift)
    let length = SongMath.seconds(part), step = max(0.5, length / 24)
    var t = 0.0
    while t <= length + RISE_SECONDS {
      entries.append(Entry(date: start.addingTimeInterval(t), snapshot: s, paired: paired, spot: spot, hop: t < 1.2, sung: t))
      t += step
    }
    for b in [0.0, 0.5, 1.0] {
      entries.append(Entry(date: start.addingTimeInterval(t + b * 1.5), snapshot: s, paired: paired, spot: spot, back: b))
    }
    entries.append(Entry(date: start.addingTimeInterval(t + 2.0), snapshot: s, paired: paired, spot: spot))
  } else if react, Provisions.given(s?.did) != nil {
    // C-302: FEED or DRINK -- up and down again as below, and what it was given eaten in four stages beside it: full, a
    // stage each third of the phrase, empty a moment, then faded and gone, as the app's (Provision.swift)
    let step = Provisions.step(s?.did), gone = step * 3 + 0.65
    for t in Set([0, step, step * 2, step * 3, 1.2, gone, gone + 0.4]).sorted() {
      entries.append(Entry(date: start.addingTimeInterval(t), snapshot: s, paired: paired, spot: spot, hop: t < 1.2,
                           serving: t >= gone + 0.4 ? nil : min(3, Int((t + 0.001) / step)), served: t < gone))
    }
  } else if react {   // the answer to a press: up, then down again
    entries.append(Entry(date: start, snapshot: s, paired: paired, spot: spot, hop: true))
    entries.append(Entry(date: start.addingTimeInterval(1.2), snapshot: s, paired: paired, spot: spot))
  } else {
    entries.append(Entry(date: start, snapshot: s, paired: paired, spot: spot))
  }
  var at = start.addingTimeInterval(react ? 90 : 60 * (2 + 4 * r.next()))
  while !still && at < end {
    let next = min(0.92, max(0.08, spot + (r.next() - 0.5) * 0.7))
    entries.append(Entry(date: at, snapshot: s, paired: paired, spot: next, facesRight: next > spot))
    spot = next
    at = at.addingTimeInterval(60 * (3 + 5 * r.next()))
  }
  return entries
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: Date(), snapshot: Snapshot(carries: true, name: "DAEMON", level: 5, word: "Content", fed: 1, watered: 1,
                                           den: Den(type: "FLOW", motif: "waves", wall: "#24375b", deep: "#152035",
                                                    floor: "#0f1727", glow: "#adc0e1")), paired: true)
  }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : Entry(date: Date(), snapshot: Shared.snapshot.map { Shared.aged($0) }, paired: Shared.paired))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    Task {
      let now = Date()
      // A button was just pressed: it answers with a hop, and its words stay a minute before the companion is asked again.
      if let s = Shared.snapshot, s.said != nil, now.timeIntervalSince(s.at) < 60 {
        let back = s.at.addingTimeInterval(60)
        return completion(Timeline(entries: withBubbles(wander(s, paired: Shared.paired, from: now, until: back, react: now.timeIntervalSince(s.at) < 10), s, from: now, until: back),
                                   policy: .after(back)))
      }
      let s = await Companion.refresh()
      // C-300: drawn again when it would change by itself -- it wakes (a nap's end, noon), or dusk or dawn turns the key
      var end = min(now.addingTimeInterval(30 * 60), nextTurn(after: now))
      if let w = s?.wakesAt, w > now { end = min(end, w.addingTimeInterval(5)) }
      completion(Timeline(entries: withBubbles(wander(s, paired: Shared.paired, from: now, until: end, react: false), s, from: now, until: end), policy: .after(end)))
    }
  }
}

let INK = Color.white
let SOFT = Color.white.opacity(0.72)
let PLAIN = Den()   // a den for a daemon whose companion has not said where it lives yet: CONTENT's

struct Sprite: View {
  let png: String?
  let asleep: Bool
  var expr: Expr? = nil             // C-119: shaded already; its eyes drawn over it here, in the sprite's own pixels
  var body: some View {
    if let png, let data = Data(base64Encoded: png), let ui = UIImage(data: data) {
      Image(uiImage: ui).interpolation(.none).resizable().scaledToFit()
        .saturation(asleep && expr == nil ? 0.4 : 1).opacity(asleep && expr == nil ? 0.75 : 1)
        .overlay {
          if let patch = expr?.patch, !patch.isEmpty {
            Canvas { c, size in
              let u = size.width / 64
              for p in patch {
                c.fill(Path(CGRect(x: p.x * u, y: p.y * u, width: p.w * u + 0.4, height: p.h * u + 0.4)), with: .color(rgb(p.rgb)))
              }
            }
          }
        }
    } else {
      Image(systemName: "questionmark").font(.title).foregroundStyle(SOFT)
    }
  }
}

// C-113: the den with the daemon in it. It stands on the floor at its spot, faces its way, hops when answered; asleep
// it lies low with a z or two; the last button's mark floats over it a moment.
struct Stage: View {
  let s: Snapshot
  let entry: Entry
  var body: some View {
    GeometryReader { g in
      let den = s.den ?? PLAIN
      let side = min(g.size.height * 0.86, g.size.width * 0.62, 192)   // 3x the game's 64, at most: it stays crisp
      let x = side / 2 + (g.size.width - side) * entry.spot
      let floor = g.size.height * FLOOR_AT
      let asleep = s.tired == "asleep"
      let above = CGPoint(x: min(g.size.width - side * 0.12, x + side * 0.36), y: max(side * 0.14, floor - side * 0.8))
      ZStack(alignment: .topLeading) {
        DenView(den: den, light: CGPoint(x: x / max(1, g.size.width), y: (floor - side / 2) / max(1, g.size.height)))
        Ellipse().fill(Color.black.opacity(0.28))   // its shadow, on the floor
          .frame(width: side * 0.55, height: side * 0.09)
          .position(x: x, y: floor + side * 0.02)
        Sprite(png: s.png, asleep: asleep, expr: s.expr)
          .scaleEffect(x: (entry.facesRight ? -1 : 1) * (s.expr?.pose.girth ?? 1), y: s.expr?.pose.squash ?? 1, anchor: .bottom)   // C-119: squashed toward its feet; C-266: as wide as it has been cared for
          .frame(width: side, height: side)
          .position(x: x, y: floor - side / 2 + side * 0.06 - (entry.hop ? side * 0.16 : 0) + (s.expr?.pose.dy ?? 0) * side / 64)
        // C-302: what it was given, on the floor in front of it -- the way it faces -- a quarter of its side, as the app's
        if let stage = entry.serving, let p = Provisions.given(s.did) {
          let w = side / 4, ahead: Double = entry.facesRight ? 1 : -1
          ProvisionView(provision: p, stage: stage)
            .frame(width: w, height: w)
            .position(x: min(g.size.width - w / 2, max(w / 2, x + ahead * (side * 0.56 - w / 2))),
                      y: floor - side + side * 0.06 + side * 0.95 - w / 2)
            .opacity(entry.served ? 1 : 0)
            .transition(.opacity)
        }
        // C-418: TRAIN sings -- the notes from its mouth, then the binary back into it
        if let song = s.song, song.part != nil, entry.sung != nil || entry.back != nil {
          let ahead: CGFloat = entry.spot < 0.5 ? 1 : -1      // toward the open side of the den
          SongFlight(song: song, sung: entry.sung, back: entry.back, side: side,
                     mouth: CGPoint(x: x + (entry.facesRight ? 1 : -1) * side * 0.14, y: floor - side * 0.55), ahead: ahead)
            .frame(width: g.size.width, height: g.size.height)
            .animation(.linear(duration: max(0.5, SongMath.seconds(song.part!) / 24)), value: entry.sung)
            .animation(.easeIn(duration: 0.5), value: entry.back)
        }
        // C-803: what it is saying, in a bubble up on the right, its tail toward it
        if let b = entry.bubble {
          BubbleView(b: b, popped: entry.popped, glow: entry.glow, side: side, room: g.size, at: entry.date)
            .transition(.scale(scale: 0.4, anchor: .bottomLeading).combined(with: .opacity))
        }
        if entry.bubble != nil {
          // its mark gives way to the bubble
        } else if let mark = s.expr?.mark, !(s.said != nil && entry.date.timeIntervalSince(s.at) < 60) {   // C-119: zz, a heart, a drop
          PixelMark(mark: mark).frame(width: max(12, side * 0.2), height: max(12, side * 0.2)).position(above)
        } else if asleep && s.expr == nil {
          Text("z  z").font(.system(size: max(9, side * 0.13), weight: .bold, design: .monospaced))
            .foregroundStyle(Color(hex: den.glow).opacity(0.8))
            .position(above)
        } else if let mark = Mark.symbol(s.did), s.said != nil, entry.date.timeIntervalSince(s.at) < 60 {
          Image(systemName: mark).font(.system(size: max(10, side * 0.16), weight: .bold))
            .foregroundStyle(Color(hex: den.glow))
            .position(above)
        }
      }
      .animation(.smooth(duration: 1.1), value: entry.spot)
      .animation(.spring(duration: 0.45, bounce: 0.45), value: entry.bubble?.id)
      .animation(.spring(duration: 0.35, bounce: 0.55), value: entry.popped)
      .animation(.spring(duration: 0.45, bounce: 0.5), value: entry.hop)
      .animation(.easeOut(duration: 0.35), value: entry.served)
    }
  }
}

// C-803: the bubble -- white paper, dark ink, the den's light round a 📣 that waits to be heard. A tap hears it
// (BubbleTapIntent); ✕ closes it (BubbleCloseIntent). Its words show for a minute after a tap, where there is room.
struct BubbleView: View {
  let b: WBubble
  let popped: Int
  let glow: Bool
  let side: CGFloat
  let room: CGSize
  let at: Date
  var body: some View {
    let e = max(13, min(26, side * 0.17)), paper = Color(red: 0.984, green: 0.973, blue: 0.937), ink = Color(red: 0.106, green: 0.102, blue: 0.133)
    let opened = Bubbles.opened.map { $0.id == b.id && at.timeIntervalSince($0.at) < 60 } ?? false
    let words = opened && room.height > 120 ? b.text : nil
    let speak = b.kind == "speak"
    ZStack(alignment: .topTrailing) {
      Button(intent: BubbleTapIntent(id: b.id)) {
        VStack(alignment: .leading, spacing: 3) {
          HStack(spacing: e * 0.2) {
            ForEach(Array((speak ? ["💬"] : b.emoji).enumerated()), id: \.offset) { i, sym in
              if i < max(1, popped) || speak {
                Text(sym).font(.system(size: e))
                  .background {
                    if sym == "📣" && b.voice == true {
                      Circle().fill(Color(red: 1, green: 0.83, blue: 0.3).opacity(glow ? 0.65 : 0.25)).scaleEffect(glow ? 1.35 : 1.05)
                    }
                  }
                  .transition(.scale(scale: 0.2).combined(with: .opacity))
              }
            }
            if speak || (b.kind == "announce" && b.voice == true) {
              Image(systemName: "play.fill").font(.system(size: e * 0.45, weight: .black)).foregroundStyle(ink)
            }
          }
          if let words {
            Text(words).font(.system(size: max(9, e * 0.48))).foregroundStyle(ink).lineLimit(3).minimumScaleFactor(0.8)
              .frame(maxWidth: room.width * 0.55, alignment: .leading)
          }
        }
        .padding(.vertical, e * 0.22).padding(.leading, e * 0.35).padding(.trailing, e * 0.8)
        .background(RoundedRectangle(cornerRadius: e * 0.6).fill(b.kind == "dream" ? paper.opacity(0.85) : paper))
        .overlay(RoundedRectangle(cornerRadius: e * 0.6).stroke(ink, style: StrokeStyle(lineWidth: 1.5, dash: b.kind == "dream" ? [3, 2] : [])))
        .overlay(alignment: .bottomLeading) {
          if b.kind == "dream" {
            Circle().fill(paper).overlay(Circle().stroke(ink, lineWidth: 1.2)).frame(width: e * 0.3, height: e * 0.3).offset(x: -e * 0.15, y: e * 0.3)
          } else {
            Rectangle().fill(paper).frame(width: e * 0.42, height: e * 0.42)
              .overlay(alignment: .bottomLeading) { Path { p in p.move(to: CGPoint(x: 0, y: 0)); p.addLine(to: CGPoint(x: 0, y: e * 0.42)); p.addLine(to: CGPoint(x: e * 0.42, y: e * 0.42)) }.stroke(ink, lineWidth: 1.5) }
              .rotationEffect(.degrees(45)).offset(x: e * 0.35, y: e * 0.2)
          }
        }
      }
      .buttonStyle(.plain)
      .accessibilityLabel(b.text ?? b.meaning)
      Button(intent: BubbleCloseIntent(id: b.id)) {
        Image(systemName: "xmark").font(.system(size: max(7, e * 0.32), weight: .black)).foregroundStyle(ink)
          .frame(width: max(14, e * 0.62), height: max(14, e * 0.62))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Close")   // DRAFT
    }
    .fixedSize()
    .position(x: room.width - min(room.width * 0.32, e * 2.6), y: max(e * 0.9, room.height * 0.24))
  }
}

// C-119: the expression's 8x8 mark in the game's own pixels (never mirrored)
struct PixelMark: View {
  let mark: Expr.Mark
  var body: some View {
    Canvas { c, size in
      let u = size.width / 8
      for (y, row) in mark.rows.enumerated() {
        for (x, ch) in row.enumerated() where ch != "." {
          c.fill(Path(CGRect(x: Double(x) * u, y: Double(y) * u, width: u + 0.3, height: u + 0.3)), with: .color(ch == "o" ? .white : rgb(mark.rgb)))
        }
      }
    }
  }
}
func rgb(_ c: [Int]) -> Color { Color(red: Double(c[0]) / 255, green: Double(c[1]) / 255, blue: Double(c[2]) / 255) }

enum Mark {
  static func symbol(_ did: String?) -> String? {
    switch did { case "feed": "heart.fill"; case "water": "drop.fill"; case "train": "bolt.fill"; case "sleep": "moon.zzz.fill"; case "wake": "sun.max.fill"; case "kept": "clock"; default: nil }
  }
}

// C-113: the day as pips -- three meals, three drinks, one training; C-279: and a moon, as well as it has slept (C-266's
// rest: full and starred rested, full tired, an outline worn out; none before the companion says)
struct Pips: View {
  let s: Snapshot
  let glow: Color
  var size: CGFloat = 6
  var body: some View {
    HStack(spacing: size * 1.4) {
      row("fork.knife", s.fed, 3)
      row("drop.fill", s.watered, 3)
      row("figure.strengthtraining.traditional", s.trained ? 1 : 0, 1)
      if let r = s.rest {
        Image(systemName: r >= 70 ? "moon.stars.fill" : r >= 40 ? "moon.fill" : "moon")
          .font(.system(size: size * 1.5, weight: .semibold)).foregroundStyle(r >= 40 ? glow : SOFT)
          .accessibilityLabel(r >= 70 ? "rested" : r >= 40 ? "tired" : "worn out")
      }
    }
  }
  func row(_ symbol: String, _ done: Int, _ of: Int) -> some View {
    HStack(spacing: size * 0.5) {
      Image(systemName: symbol).font(.system(size: size * 1.3, weight: .semibold)).foregroundStyle(SOFT)
      ForEach(0..<of, id: \.self) { i in
        Circle().fill(i < done ? glow : .clear)
          .overlay(Circle().stroke(glow.opacity(i < done ? 0 : 0.55), lineWidth: 1))
          .frame(width: size, height: size)
      }
    }
  }
}

// C-301: JOURNEY -- the app opened on its JOURNEY tab (JourneyIntent), drawn as the care keys are, in the den's ink outlined
struct JourneyButton: View {
  let compact: Bool
  let den: Den
  var k: CGFloat = 1
  var body: some View {
    Button(intent: JourneyIntent()) {
      Group {
        if compact { Image(systemName: "map.fill").font(.system(size: 13 * k, weight: .bold)) }
        else { Label("Journey", systemImage: "map.fill").font(.system(size: 12 * k, weight: .semibold)).labelStyle(.titleAndIcon) }   // DRAFT
      }
      .frame(maxWidth: .infinity, minHeight: (compact ? 26 : 30) * k)
    }
    .buttonStyle(.plain)
    .foregroundStyle(Color(hex: den.glow))
    .background(RoundedRectangle(cornerRadius: 8).fill(Color(hex: den.deep).opacity(0.55)))
    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(hex: den.glow), lineWidth: 1.5))
    .accessibilityLabel("Open JOURNEY")
  }
}

struct CareButton<I: AppIntent>: View {
  let intent: I
  let label: String
  let symbol: String
  let compact: Bool
  let den: Den
  let done: Bool     // C-113: today's are all done -- it still works, quieter
  var k: CGFloat = 1 // C-113: the widget's scale (DaemonWidgetView.scale), so a smaller iPhone gets a smaller button
  var pressed = false  // C-122: this was the button just pressed -- lit, ringed, and a check while the daemon hops
  var hop = false
  var body: some View {
    Button(intent: intent) {
      Group {
        if compact {
          Image(systemName: hop ? "checkmark" : symbol).font(.system(size: 13 * k, weight: .bold))
        } else {
          Label(hop ? "Done" : label, systemImage: hop ? "checkmark" : symbol).font(.system(size: 12 * k, weight: .semibold))   // DRAFT
            .labelStyle(.titleAndIcon)
        }
      }
      .contentTransition(.symbolEffect(.replace))
      .frame(maxWidth: .infinity, minHeight: (compact ? 26 : 30) * k)
    }
    .buttonStyle(.plain)
    .foregroundStyle(Color(hex: den.deep))
    .background(RoundedRectangle(cornerRadius: 8).fill(pressed ? Color.white : Color(hex: den.glow).opacity(done ? 0.75 : 0.95)))
    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(hex: den.glow), lineWidth: pressed ? 2 : 0))
    // C-682 (the user: "some buttons seem not to work or grey out once the daemon is full"): a ✓ says the day's are done; it is
    // not greyed as if it were off, and it still works
    .overlay(alignment: .topTrailing) {
      if done && !hop { Image(systemName: "checkmark").font(.system(size: 7 * k, weight: .black)).foregroundStyle(Color(hex: den.deep)).padding(3 * k) }
    }
    .accessibilityLabel(done ? "\(label), done for today" : label)   // DRAFT
    .scaleEffect(hop ? 1.08 : 1)
    .animation(.spring(duration: 0.35, bounce: 0.5), value: hop)
  }
}

struct Buttons: View {
  let s: Snapshot
  let compact: Bool
  var k: CGFloat = 1
  var entry: Entry? = nil
  // C-122: the button just pressed stays lit while its words are shown (a minute), and shows a check during the hop
  func pressed(_ kind: String) -> Bool {
    guard let e = entry, s.did == kind, s.said != nil else { return false }
    return e.date.timeIntervalSince(s.at) < 60
  }
  var body: some View {
    let den = s.den ?? PLAIN, hop = entry?.hop ?? false
    HStack(spacing: 6 * k) {
      // C-279 (the user, 2026-11-03): feed, drink, train, sleep -- the pips' order, and the app's
      CareButton(intent: FeedIntent(), label: "Feed", symbol: "fork.knife", compact: compact, den: den, done: s.fed >= 3, k: k,
                 pressed: pressed("feed"), hop: hop && pressed("feed"))
      CareButton(intent: WaterIntent(), label: "Drink", symbol: "drop.fill", compact: compact, den: den, done: s.watered >= 3, k: k,
                 pressed: pressed("water"), hop: hop && pressed("water"))
      // C-301 (the user, 2026-11-05): one key that follows the day -- WAKE while it sleeps, SLEEP from dusk, TRAIN from dawn
      if s.tired == "asleep" {
        CareButton(intent: WakeIntent(), label: "Wake", symbol: "sun.max.fill", compact: compact, den: den, done: false, k: k,
                   pressed: pressed("wake"), hop: hop && pressed("wake"))   // DRAFT
      } else if isNight(entry?.date ?? Date()) {
        CareButton(intent: SleepIntent(), label: "Sleep", symbol: "moon.fill", compact: compact, den: den, done: false, k: k,
                   pressed: pressed("sleep"), hop: hop && pressed("sleep"))   // C-114
      } else {
        CareButton(intent: TrainIntent(), label: "Learn", symbol: "figure.strengthtraining.traditional", compact: compact, den: den,
                   done: s.trained, k: k, pressed: pressed("train"), hop: hop && pressed("train"))
      }
      PlaceButton(place: Shared.config.fourth, compact: compact, den: den, k: k)   // C-301; C-739: the place WIDGET SETTINGS names
    }
  }
}

// C-739: a place key -- the fourth care key, or a site in SITES -- drawn as JOURNEY's is, in the den's ink outlined. A site
// shows its own pixel icon; NONE is an empty, quieter key that does nothing.
struct PlaceButton: View {
  let place: String
  let compact: Bool
  let den: Den
  var k: CGFloat = 1
  var body: some View {
    let site = Place.site(place)
    let face = Group {
      if let site {
        Image("site-\(site)").resizable().interpolation(.none).scaledToFit().frame(width: (compact ? 20 : 24) * k, height: (compact ? 20 : 24) * k)
      } else if compact || place == "none" {
        Image(systemName: Place.symbol(place)).font(.system(size: 13 * k, weight: .bold))
      } else {
        Label(place == "tab:journey" ? "Journey" : Place.name(place).capitalized, systemImage: Place.symbol(place))
          .font(.system(size: 12 * k, weight: .semibold)).labelStyle(.titleAndIcon).lineLimit(1).minimumScaleFactor(0.6)   // DRAFT
      }
    }
    .frame(maxWidth: .infinity, minHeight: (compact ? 26 : 30) * k)
    Group {
      if place == "none" {
        face.opacity(0.35).accessibilityLabel("No place chosen")   // DRAFT
      } else {
        Button(intent: PlaceIntent(place: place)) { face }.buttonStyle(.plain).accessibilityLabel("Open \(Place.name(place))")   // DRAFT
      }
    }
    .foregroundStyle(Color(hex: den.glow))
    .background(RoundedRectangle(cornerRadius: 8).fill(Color(hex: den.deep).opacity(0.55)))
    .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(hex: den.glow), lineWidth: 1.5))
  }
}

// C-739: the four sites, in SITES' place
struct SiteKeys: View {
  let s: Snapshot
  let compact: Bool
  var k: CGFloat = 1
  var body: some View {
    let den = s.den ?? PLAIN, sites = Shared.config.sites
    HStack(spacing: 6 * k) {
      ForEach(0..<4, id: \.self) { i in PlaceButton(place: i < sites.count ? sites[i] : "none", compact: true, den: den, k: k) }
    }
  }
}

// C-739: the chip at the widget's top -- SITES while the care shows, CARE while the sites do
struct ModeChip: View {
  let den: Den
  var k: CGFloat = 1
  var body: some View {
    Button(intent: ModeIntent()) {
      Text(Shared.sitesShown ? "CARE" : "SITES").font(.system(size: 9 * k, weight: .bold, design: .monospaced)).tracking(1)   // DRAFT
        .padding(.horizontal, 6 * k).padding(.vertical, 2 * k)
    }
    .buttonStyle(.plain)
    .foregroundStyle(Color(hex: den.glow))
    .overlay(Capsule().stroke(Color(hex: den.glow).opacity(0.8), lineWidth: 1))
    .accessibilityLabel(Shared.sitesShown ? "Show the care keys" : "Show your sites")   // DRAFT
  }
}

// the bottom row: the care, or the sites
struct Keys: View {
  let s: Snapshot
  let compact: Bool
  var k: CGFloat = 1
  var entry: Entry? = nil
  var body: some View {
    if Shared.sitesShown { SiteKeys(s: s, compact: compact, k: k) }
    else { Buttons(s: s, compact: compact, k: k, entry: entry) }
  }
}

struct Said: View {
  let text: String
  var body: some View { Text(text).font(.system(size: 11)).foregroundStyle(SOFT).multilineTextAlignment(.center) }
}

struct DaemonWidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry

  var body: some View {
    let den = entry.snapshot?.den ?? PLAIN
    Group {
      if !entry.paired {
        Said(text: "Open DAEMONS and pair this phone with your companion.")
      } else if let s = entry.snapshot, s.carries {
        switch family {
        case .accessoryCircular: circular(s)
        case .accessoryRectangular: rectangular(s)
        default:
          // C-113: widgets are not one size -- a small one is 141pt on the smallest iPhone and 170 on the largest -- so the
          // words, the pips and the buttons are scaled from the room the widget actually has.
          GeometryReader { g in
            let k = min(1.1, max(0.78, g.size.width / (family == .systemSmall ? 138 : 332)))
            switch family {
            case .systemSmall: small(s, k)
            case .systemLarge: large(s, k)
            default: medium(s, k)
            }
          }
        }
      } else if entry.snapshot != nil {
        Said(text: "No daemon here. SEND one in the game, then choose it for THIS PHONE'S WIDGET under DEVICE in the app.")
      } else {
        Said(text: "Looking for your companion...")
      }
    }
    .containerBackground(for: .widget) {
      if family == .accessoryCircular || family == .accessoryRectangular { Color.clear }
      else {
        ZStack(alignment: .top) {
          LinearGradient(colors: [Color(hex: den.wall), Color(hex: den.deep)], startPoint: .top, endPoint: .bottom)
          // C-312: on a night of light, the book mended, the den's bands in the sky -- the top six sixteenths, as the den
          if let sky = entry.snapshot?.sky, Aurora.shows(sky, at: entry.date) {
            GeometryReader { g in
              VStack(spacing: 0) {
                ForEach(Array(Aurora.sky(sky).enumerated()), id: \.offset) { _, b in
                  Color(hex: b.0).opacity(b.1).frame(height: g.size.height / 16)
                }
              }
            }
          }
        }
      }
    }
  }

  func name(_ s: Snapshot, _ size: CGFloat) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: size * 0.4) {
      Text(s.name).font(.system(size: size, weight: .bold, design: .monospaced)).foregroundStyle(INK)
        .lineLimit(1).minimumScaleFactor(0.7)
      Text("Lv\(s.level)").font(.system(size: size * 0.75, design: .monospaced)).foregroundStyle(SOFT).fixedSize()
    }
  }

  // What it would say now: a button's answer, else the meal-time cue -- on a line of its own, never cut to "Kept un..."
  func line(_ s: Snapshot, _ size: CGFloat, lines: Int = 2) -> some View {
    Group {
      if let l = s.said ?? s.cue {
        Text(l).font(.system(size: size)).foregroundStyle(SOFT).lineLimit(lines).minimumScaleFactor(0.8)
          .fixedSize(horizontal: false, vertical: true)
      }
    }
  }

  func stage(_ s: Snapshot) -> some View {
    Stage(s: s, entry: entry).clipShape(RoundedRectangle(cornerRadius: 10))
  }

  // Small: the name, the den and the buttons. Its word and its answers are the den's to show (the mark, the z).
  func small(_ s: Snapshot, _ k: CGFloat) -> some View {
    VStack(spacing: 5 * k) {
      HStack { name(s, 11 * k); Spacer(minLength: 0); ModeChip(den: s.den ?? PLAIN, k: k) }   // C-739
      stage(s).frame(maxHeight: .infinity)
      Keys(s: s, compact: true, k: k, entry: entry)
    }
  }

  func medium(_ s: Snapshot, _ k: CGFloat) -> some View {
    HStack(spacing: 10 * k) {
      stage(s).frame(maxWidth: .infinity)
      VStack(alignment: .leading, spacing: 4 * k) {
        HStack(alignment: .firstTextBaseline) { name(s, 14 * k); Spacer(minLength: 0); ModeChip(den: s.den ?? PLAIN, k: k) }   // C-739
        Text(s.word).font(.system(size: 15 * k, weight: .semibold)).foregroundStyle(INK).lineLimit(1).minimumScaleFactor(0.7)
        Pips(s: s, glow: Color(hex: (s.den ?? PLAIN).glow), size: 5 * k)
        line(s, 11 * k)
        Spacer(minLength: 0)
        Keys(s: s, compact: true, k: k, entry: entry)
      }
      .frame(width: 148 * k)
    }
  }

  func large(_ s: Snapshot, _ k: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 8 * k) {
      HStack(alignment: .firstTextBaseline) {
        name(s, 15 * k)
        Spacer(minLength: 6)
        Text(s.word).font(.system(size: 13 * k, weight: .semibold)).foregroundStyle(SOFT).lineLimit(1).minimumScaleFactor(0.7)
        ModeChip(den: s.den ?? PLAIN, k: k)   // C-739
      }
      stage(s).frame(maxHeight: .infinity)
      Pips(s: s, glow: Color(hex: (s.den ?? PLAIN).glow), size: 7 * k)
      line(s, 12 * k)
      Keys(s: s, compact: Shared.sitesShown, k: k, entry: entry)
    }
  }

  // The lock screen: the system tints it, so no den -- the daemon itself, and the day as one ring.
  func circular(_ s: Snapshot) -> some View {
    let done = Double(s.fed + s.watered + (s.trained ? 1 : 0))
    return Gauge(value: done, in: 0...7) {
      Sprite(png: s.png, asleep: s.tired == "asleep").padding(6)
    }
    .gaugeStyle(.accessoryCircularCapacity)
    .widgetAccentable()
  }

  func rectangular(_ s: Snapshot) -> some View {
    HStack(spacing: 6) {
      Sprite(png: s.png, asleep: s.tired == "asleep").frame(width: 40, height: 40)
      VStack(alignment: .leading, spacing: 2) {
        Text(s.name).font(.system(size: 13, weight: .bold, design: .monospaced)).lineLimit(1).minimumScaleFactor(0.7).widgetAccentable()
        Text(s.said ?? s.word).font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.7)
        Text("fed \(s.fed)/3 · water \(s.watered)/3\(s.trained ? " · learned" : "")").font(.system(size: 11)).lineLimit(1).minimumScaleFactor(0.7)
      }
      Spacer(minLength: 0)
    }
  }
}

struct DaemonWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: KIND, provider: Provider()) { DaemonWidgetView(entry: $0) }
      .configurationDisplayName("Your daemon")
      .description("The daemon this phone hosts, in its den: FEED, DRINK, LEARN or SLEEP as the day goes, a place of your choosing, and SITES for your four sites.")   // DRAFT
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular])
  }
}

@main
struct DaemonWidgets: WidgetBundle {
  // C-739: the two lock-screen keys, TALK's Live Activity, and (iOS 18) TALK as a lock-screen control
  var body: some Widget {
    DaemonWidget()
    LockKeyOne()
    LockKeyTwo()
    TalkActivity()
    if #available(iOS 18.0, *) { TalkControl() }
  }
}
