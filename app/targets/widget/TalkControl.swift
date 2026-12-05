// C-739: TALK on the lock screen -- a control (iOS 18) the user puts in one of the lock screen's two corners or in Control
// Centre, running TalkIntent (LockTalk.swift); and the Live Activity it shows while the daemon listens and answers there.
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@available(iOS 18.0, *)
struct TalkControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "DaemonTalk") {
      ControlWidgetButton(action: TalkIntent()) { Label("Talk", systemImage: "waveform") }   // DRAFT
    }
    .displayName("Talk with your daemon")   // DRAFT
    .description("It listens, and answers in its voice.")   // DRAFT
  }
}

struct TalkActivityView: View {
  let name: String
  let state: TalkAttributes.ContentState
  var line: String {
    switch state.stage {
    case "listening": return "\(name) is listening…"     // DRAFT
    case "thinking": return state.words.isEmpty ? "\(name) is thinking…" : state.words   // DRAFT
    default: return state.words
    }
  }
  var body: some View {
    HStack(alignment: .top, spacing: 10) {
      Image(systemName: state.stage == "listening" ? "waveform" : state.stage == "failed" ? "exclamationmark.bubble" : "bubble.left.fill")
        .font(.system(size: 20, weight: .bold)).foregroundStyle(.white)
        .symbolEffect(.variableColor.iterative, isActive: state.stage == "listening" || state.stage == "thinking")
      VStack(alignment: .leading, spacing: 3) {
        Text(name).font(.system(size: 12, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.7))
        Text(line).font(.system(size: 14)).foregroundStyle(.white).lineLimit(4)
      }
      Spacer(minLength: 0)
    }
    .padding(14)
  }
}

struct TalkActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TalkAttributes.self) { ctx in
      TalkActivityView(name: ctx.attributes.name, state: ctx.state).activityBackgroundTint(Color(hex: "#142640"))
    } dynamicIsland: { ctx in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) { TalkActivityView(name: ctx.attributes.name, state: ctx.state) }
      } compactLeading: {
        Image(systemName: "waveform").foregroundStyle(.white)
      } compactTrailing: {
        Text(ctx.state.stage == "listening" ? "…" : "").foregroundStyle(.white)
      } minimal: {
        Image(systemName: "waveform").foregroundStyle(.white)
      }
    }
  }
}
