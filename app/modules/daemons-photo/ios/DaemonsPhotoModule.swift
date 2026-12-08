// C-795 (from the Tiiny app's photo-pick): One photo, picked in iOS's own picker: it runs outside the app and hands over only what is picked, so nothing is asked for. Made small on
// the way in, without ever holding the whole photo drawn; JPEG, with none of the photo's own notes (where and when it was taken).
import ExpoModulesCore
import ImageIO
import PhotosUI
import UIKit
import UniformTypeIdentifiers

public class DaemonsPhotoModule: Module {
  private weak var picker: PHPickerViewController? // it goes when it is closed, however that comes about

  public func definition() -> ModuleDefinition {
    Name("DaemonsPhoto")

    AsyncFunction("pick") { (to: URL, most: Int, promise: Promise) in
      if let before = self.picker {
        if before.presentingViewController != nil { return promise.reject("DaemonsPhoto", "The photos are being shown already.") }
        (before.delegate as? Picking)?.done(nil) // it was never shown, or what it was over has gone
      }
      guard let on = self.appContext?.utilities?.currentViewController() else {
        return promise.reject("DaemonsPhoto", "The photos could not be shown.")
      }
      let picking = Picking { picked in
        guard let picked else { return promise.resolve(false) }
        picked.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { file, _ in // which is there only until this ends
          if let file, small(file, most, to) { promise.resolve(true) } else { promise.reject("DaemonsPhoto", "The photo could not be read.") }
        }
      }
      var asked = PHPickerConfiguration()
      asked.filter = .images
      let picker = PHPickerViewController(configuration: asked)
      picker.delegate = picking
      objc_setAssociatedObject(picker, &Picking.kept, picking, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      self.picker = picker
      on.present(picker, animated: true)
      if picker.presentingViewController != nil { picker.presentationController?.delegate = picking } // asked for sooner, it would keep one refused
    }.runOnQueue(.main)
  }
}

/// Tells once what was picked; nil if none was. The picker alone keeps it, so if that goes without a word (it was refused, or went with the
/// sheet under it), so does this, and says nil.
private class Picking: NSObject, PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
  static var kept: UInt8 = 0
  private var tell: ((NSItemProvider?) -> Void)?

  init(_ tell: @escaping (NSItemProvider?) -> Void) { self.tell = tell }

  deinit { done(nil) }

  func done(_ picked: NSItemProvider?) {
    let tell = self.tell
    self.tell = nil
    tell?(picked)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true) { self.done(results.first?.itemProvider) }
  }

  func presentationControllerDidDismiss(_ controller: UIPresentationController) { done(nil) }
}

private func small(_ file: URL, _ most: Int, _ to: URL) -> Bool {
  guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
    let about = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
    let wide = about[kCGImagePropertyPixelWidth] as? Double, let high = about[kCGImagePropertyPixelHeight] as? Double,
    wide > 0, high > 0
  else { return false }
  let longest = min(max(wide, high), Double(most) * min(4, max(wide, high) / min(wide, high)))
  let how = [
    kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceCreateThumbnailWithTransform: true, // the way up it was taken
    kCGImageSourceThumbnailMaxPixelSize: longest,
  ] as [CFString: Any]
  guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, how as CFDictionary),
    let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.8)
  else { return false }
  return (try? jpeg.write(to: to, options: .atomic)) != nil
}
