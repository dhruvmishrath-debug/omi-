import AppKit
import React

@objc(OmiShortcuts)
class OmiShortcuts: RCTEventEmitter {
  private var monitor: Any?

  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]! { ["OmiShortcut"] }

  override func startObserving() {
    guard monitor == nil else { return }
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
      guard event.modifierFlags.contains(.command), let key = event.charactersIgnoringModifiers?.lowercased() else { return event }
      let action: String?
      switch key {
      case "n": action = "newTask"
      case "k": action = "search"
      case ",": action = "settings"
      default: action = nil
      }
      if let action { self?.sendEvent(withName: "OmiShortcut", body: action); return nil }
      return event
    }
  }

  override func stopObserving() {
    if let monitor { NSEvent.removeMonitor(monitor); self.monitor = nil }
  }
}
