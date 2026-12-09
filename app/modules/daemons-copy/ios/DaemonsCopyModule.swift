// C-795: words copied, from CHAT -- the app has no other way to the pasteboard.
import ExpoModulesCore
import UIKit

public class DaemonsCopyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DaemonsCopy")
    AsyncFunction("copy") { (text: String) in UIPasteboard.general.string = text }.runOnQueue(.main)
  }
}
