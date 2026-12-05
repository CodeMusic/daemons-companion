// C-739 (the user, 2026-12-04): the site pane's ✕ puts the app away, back to the Home Screen where the widget is, the app
// still running -- as the phone's home button does. iOS gives an app no public way to do this; UIKit answers `suspend`,
// which is what its own system gestures send. The user chose it knowing an App Store review may object (internal
// TestFlight builds are not reviewed); docs/WIDGET-SITES.md says so.
import ExpoModulesCore
import UIKit
import WidgetKit

public class DaemonsHideModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DaemonsHide")
    Function("hide") {
      DispatchQueue.main.async {
        let away = NSSelectorFromString("suspend")
        if UIApplication.shared.responds(to: away) { UIApplication.shared.perform(away) }
      }
    }
    // C-739: the lock screen's TALK control drawn again after WIDGET SETTINGS change (the beta on or off)
    Function("reloadControls") {
      if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
    }
  }
}
