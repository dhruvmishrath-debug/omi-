import AppKit
import React

@objc(OmiShortcuts)
class OmiShortcuts: RCTEventEmitter {
  private var monitor: Any?
  private var globalFnMonitor: Any?
  private var miniObserver: NSObjectProtocol?
  private var clipboardObserver: NSObjectProtocol?
  private var fnHeld = false
  private var fnRecording = false
  private var fnTarget = "mini"
  private var fnStart: DispatchWorkItem?
  private var fnReleaseCheck: Timer?
  private var fnRequiresPhysicalKey = true
  private var shortcutCaptureActive = false
  private var shortcutCaptureSuppressedUntil: TimeInterval = 0
  private var customShortcutKeyDown = false

  override static func requiresMainQueueSetup() -> Bool { true }
  override func supportedEvents() -> [String]? { ["OmiShortcut", "OmiMiniCommand", "OmiClipboardPaste", "OmiShortcutCapture"] }

  override func startObserving() {
    guard monitor == nil else { return }
    miniObserver = NotificationCenter.default.addObserver(forName: Notification.Name.omiMiniCommand, object: nil, queue: .main) { [weak self] event in
      self?.sendEvent(withName: "OmiMiniCommand", body: event.userInfo)
    }
    clipboardObserver = NotificationCenter.default.addObserver(forName: Notification.Name("OmiClipboardPaste"), object: nil, queue: .main) { [weak self] event in
      self?.sendEvent(withName: "OmiClipboardPaste", body: event.userInfo)
    }
    globalFnMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.flagsChanged, .keyDown, .keyUp]) { [weak self] event in
      DispatchQueue.main.async { self?.handleDictationShortcut(event) }
    }
    monitor = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp, .flagsChanged]) { [weak self] event in
      if event.type == .flagsChanged {
        MainActor.assumeIsolated { self?.handleDictationShortcut(event) }
        return event
      }
      let handled = MainActor.assumeIsolated { self?.handleDictationShortcut(event) ?? false }
      if handled { return nil }
      guard event.type == .keyDown else { return event }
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
      case ".": action = "stopTask"
      case "b": action = "toggleSidebar"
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
    if let clipboardObserver { NotificationCenter.default.removeObserver(clipboardObserver); self.clipboardObserver = nil }
    DispatchQueue.main.async {
      self.shortcutCaptureActive = false
      self.endFunctionKeyHold()
      OmiMiniStore.shared.state = OmiMiniState()
    }
  }

  @objc(beginShortcutCapture:rejecter:)
  func beginShortcutCapture(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.shortcutCaptureActive = true
      resolve(true)
    }
  }

  @MainActor
  @discardableResult
  private func handleDictationShortcut(_ event: NSEvent) -> Bool {
    if shortcutCaptureActive {
      if event.type == .flagsChanged, event.keyCode == 63, event.modifierFlags.contains(.function) {
        saveCapturedShortcut(value: "fn", label: "Fn")
        return true
      }
      guard event.type == .keyDown, event.keyCode != 63 else { return true }
      let modifiers = event.modifierFlags.intersection([.command, .shift, .control, .option])
      let raw = modifiers.rawValue
      let label = shortcutLabel(event: event, modifiers: modifiers)
      saveCapturedShortcut(value: "\(event.keyCode):\(raw)", label: label)
      return true
    }
    guard ProcessInfo.processInfo.systemUptime >= shortcutCaptureSuppressedUntil else { return false }
    let configured = UserDefaults.standard.string(forKey: "omi.dictationShortcut") ?? "fn"
    if configured == "fn" {
      if event.type == .flagsChanged { handleFunctionKey(event) }
      return false
    }
    let pair = configured.split(separator: ":", maxSplits: 1).compactMap { UInt($0) }
    guard pair.count == 2, pair[0] <= UInt(UInt16.max) else { return false }
    let keyCode = UInt16(pair[0])
    let flags = NSEvent.ModifierFlags(rawValue: pair[1])
    let actual = event.modifierFlags.intersection([.command, .shift, .control, .option])
    guard event.keyCode == keyCode, actual == flags else {
      if customShortcutKeyDown && event.type == .keyUp && event.keyCode == keyCode {
        customShortcutKeyDown = false
        endFunctionKeyHold()
        return true
      }
      return false
    }
    if event.type == .keyDown, !customShortcutKeyDown, !fnHeld {
      customShortcutKeyDown = true
      fnHeld = true
      fnRequiresPhysicalKey = false
      let start = DispatchWorkItem { [weak self] in
        MainActor.assumeIsolated { self?.beginFunctionKeyRecording() }
      }
      fnStart = start
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.08, execute: start)
      return true
    }
    if event.type == .keyUp, customShortcutKeyDown {
      customShortcutKeyDown = false
      endFunctionKeyHold()
      return true
    }
    return customShortcutKeyDown
  }

  @MainActor
  private func saveCapturedShortcut(value: String, label: String) {
    shortcutCaptureActive = false
    shortcutCaptureSuppressedUntil = ProcessInfo.processInfo.systemUptime + 0.8
    UserDefaults.standard.set(value, forKey: "omi.dictationShortcut")
    UserDefaults.standard.set(label, forKey: "omi.dictationShortcutLabel")
    sendEvent(withName: "OmiShortcutCapture", body: ["label": label])
  }

  private func shortcutLabel(event: NSEvent, modifiers: NSEvent.ModifierFlags) -> String {
    var parts: [String] = []
    if modifiers.contains(.control) { parts.append("⌃") }
    if modifiers.contains(.option) { parts.append("⌥") }
    if modifiers.contains(.shift) { parts.append("⇧") }
    if modifiers.contains(.command) { parts.append("⌘") }
    let key = event.charactersIgnoringModifiers?.trimmingCharacters(in: .whitespacesAndNewlines)
    parts.append(key?.isEmpty == false ? key!.uppercased() : "Key \(event.keyCode)")
    return parts.joined(separator: " ")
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
    guard NSApp.windows.contains(where: { ($0.title == "Omi mini" || $0.title == "Omi") && $0.isVisible && !$0.isMiniaturized }) else { return }

    fnHeld = true
    fnRequiresPhysicalKey = true
    let start = DispatchWorkItem { [weak self] in
      MainActor.assumeIsolated { self?.beginFunctionKeyRecording() }
    }
    fnStart = start
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: start)
  }

  @MainActor
  private func beginFunctionKeyRecording() {
    guard fnHeld else { return }
    if fnRequiresPhysicalKey {
      guard CGEventSource.flagsState(.combinedSessionState).contains(.maskSecondaryFn),
            NSApp.windows.contains(where: { ($0.title == "Omi mini" || $0.title == "Omi") && $0.isVisible && !$0.isMiniaturized }) else {
        endFunctionKeyHold()
        return
      }
    }
    let mainWindowIsOpen = NSApp.windows.contains {
      $0.title == "Omi" && $0.isVisible && !$0.isMiniaturized
    }
    fnTarget = mainWindowIsOpen ? "main" : "mini"
    fnRecording = true
    OmiMiniStore.shared.send("fnDown", fields: ["target": fnTarget])
    if fnRequiresPhysicalKey {
      // Recover if macOS drops the Fn release event during a focus or space change.
      let timer = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
        if !CGEventSource.flagsState(.combinedSessionState).contains(.maskSecondaryFn) {
          MainActor.assumeIsolated { self?.endFunctionKeyHold() }
        }
      }
      fnReleaseCheck = timer
      RunLoop.main.add(timer, forMode: .common)
    }
  }

  @MainActor
  private func endFunctionKeyHold() {
    fnHeld = false
    fnStart?.cancel()
    fnStart = nil
    fnReleaseCheck?.invalidate()
    fnReleaseCheck = nil
    if fnRecording {
      fnRecording = false
      OmiMiniStore.shared.send("fnUp", fields: ["target": fnTarget])
    }
    fnTarget = "mini"
    fnRequiresPhysicalKey = true
  }

  @objc(updateMiniState:)
  func updateMiniState(_ state: NSDictionary) {
    guard JSONSerialization.isValidJSONObject(state),
          let data = try? JSONSerialization.data(withJSONObject: state),
          let snapshot = try? JSONDecoder().decode(OmiMiniState.self, from: data) else { return }
    DispatchQueue.main.async { OmiMiniStore.shared.state = snapshot }
  }
}
