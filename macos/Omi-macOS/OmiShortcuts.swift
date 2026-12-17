import AppKit
import React

@objc(OmiShortcuts)
class OmiShortcuts: RCTEventEmitter {
  private var monitor: Any?
  private var globalFnMonitor: Any?
  private var miniObserver: NSObjectProtocol?
  private var openSkyObserver: NSObjectProtocol?
  private var clipboardObserver: NSObjectProtocol?
  private var fnHeld = false
  private var fnRecording = false
  private var fnTarget = "mini"
  private var fnStart: DispatchWorkItem?

  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]? { ["OmiShortcut", "OmiMiniCommand", "OmiOpenSkyEvent", "OmiClipboardPaste"] }

  override func startObserving() {
    guard monitor == nil else { return }
    miniObserver = NotificationCenter.default.addObserver(forName: Notification.Name.omiMiniCommand, object: nil, queue: .main) { [weak self] event in
      self?.sendEvent(withName: "OmiMiniCommand", body: event.userInfo)
    }
    openSkyObserver = NotificationCenter.default.addObserver(forName: Notification.Name("OmiOpenSkyEvent"), object: nil, queue: .main) { [weak self] event in
      self?.sendEvent(withName: "OmiOpenSkyEvent", body: event.userInfo)
    }
    clipboardObserver = NotificationCenter.default.addObserver(forName: Notification.Name("OmiClipboardPaste"), object: nil, queue: .main) { [weak self] event in
      self?.sendEvent(withName: "OmiClipboardPaste", body: event.userInfo)
    }
    globalFnMonitor = NSEvent.addGlobalMonitorForEvents(matching: .flagsChanged) { [weak self] event in
      DispatchQueue.main.async { self?.handleFunctionKey(event) }
    }
    monitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged]) { [weak self] event in
      if event.type == .flagsChanged {
        MainActor.assumeIsolated { self?.handleFunctionKey(event) }
        return event
      }
      if event.modifierFlags.intersection([.command, .shift, .control, .option]) == .command, event.charactersIgnoringModifiers?.lowercased() == "v" {
        let consumed = MainActor.assumeIsolated { OmiSecureStore.consumeClipboardAttachmentPasteShortcut() }
        if consumed { return nil }
      }
      // A shortcut chord inside Omi takes precedence over bare Fn dictation.
      MainActor.assumeIsolated {
        if self?.fnHeld == true { self?.endFunctionKeyHold() }
      }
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
    if let globalFnMonitor { NSEvent.removeMonitor(globalFnMonitor); self.globalFnMonitor = nil }
    if let miniObserver { NotificationCenter.default.removeObserver(miniObserver); self.miniObserver = nil }
    if let openSkyObserver { NotificationCenter.default.removeObserver(openSkyObserver); self.openSkyObserver = nil }
    if let clipboardObserver { NotificationCenter.default.removeObserver(clipboardObserver); self.clipboardObserver = nil }
    DispatchQueue.main.async {
      self.endFunctionKeyHold()
      OmiMiniStore.shared.state = OmiMiniState()
    }
  }

  @MainActor
  private func handleFunctionKey(_ event: NSEvent) {
    let modifiers = event.modifierFlags
    let chord: NSEvent.ModifierFlags = [.command, .control, .option, .shift]
    guard modifiers.contains(.function), modifiers.intersection(chord).isEmpty else {
      endFunctionKeyHold()
      return
    }
    // Physical Fn/Globe. Other keys can carry the function flag too.
    guard event.keyCode == 63, !fnHeld else { return }
    guard NSApp.windows.contains(where: { $0.title == "Omi mini" && $0.isVisible }) else { return }

    fnHeld = true
    let start = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated { self?.beginFunctionKeyRecording() }
    }
    fnStart = start
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: start)
  }

  @MainActor
  private func beginFunctionKeyRecording() {
    guard fnHeld else { return }
    guard NSApp.windows.contains(where: { $0.title == "Omi mini" && $0.isVisible }) else {
      endFunctionKeyHold()
      return
    }
    // When the main Omi window is open, Fn dictation should land in its composer.
    // Keep the destination for the whole hold so release always stops that session.
    let mainWindowIsOpen = NSApp.windows.contains {
      $0.title == "Omi" && $0.isVisible && !$0.isMiniaturized
    }
    fnTarget = mainWindowIsOpen ? "main" : "mini"
    fnRecording = true
    OmiMiniStore.shared.send("fnDown", fields: [
      "target": fnTarget,
      "text": OmiMiniStore.shared.voiceDraft,
    ])
  }

  @MainActor
  private func endFunctionKeyHold() {
    fnHeld = false
    fnStart?.cancel()
    fnStart = nil
    if fnRecording {
      fnRecording = false
      OmiMiniStore.shared.send("fnUp", fields: ["target": fnTarget])
    }
    fnTarget = "mini"
  }

  @objc(updateMiniState:)
  func updateMiniState(_ state: NSDictionary) {
    guard JSONSerialization.isValidJSONObject(state),
          let data = try? JSONSerialization.data(withJSONObject: state),
          let snapshot = try? JSONDecoder().decode(OmiMiniState.self, from: data) else { return }
    DispatchQueue.main.async { OmiMiniStore.shared.state = snapshot }
  }
}
