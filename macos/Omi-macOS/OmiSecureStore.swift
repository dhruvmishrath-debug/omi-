import Foundation
import FoundationModels
import Security
import React
import AppKit
import ServiceManagement
import UserNotifications
import ApplicationServices
import CoreGraphics
import ScreenCaptureKit
import PDFKit
import UniformTypeIdentifiers
import ImageIO
import Vision
import CoreImage.CIFilterBuiltins

@objc(OmiSecureStore)
class OmiSecureStore: NSObject {
  static func requiresMainQueueSetup() -> Bool { false }

  private static let companionQueue = DispatchQueue(label: "omi.companion")
  private static var companionInput: FileHandle?
  private static var companionProcess: Process?
  private static var companionActivityDirectory: URL?
  private static var androidQRPairing: (service: String, password: String, createdAt: Date)?
  private static let mirrorQueue = DispatchQueue(label: "omi.androidMirror")
  private static let codingProcessLock = NSLock()
  private static var codingProcess: Process?
  private static var clipboardPasteTargetEnabled = false

  private static func launchCodingProcess(_ process: Process) throws {
    codingProcessLock.lock()
    defer { codingProcessLock.unlock() }
    try process.run()
    codingProcess = process
  }

  private static func clearCodingProcess(_ process: Process) {
    codingProcessLock.lock()
    defer { codingProcessLock.unlock() }
    if codingProcess === process { codingProcess = nil }
  }

  @objc(cancelCodingTask:rejecter:)
  func cancelCodingTask(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.codingProcessLock.lock()
    if let process = Self.codingProcess, process.isRunning { process.terminate() }
    Self.codingProcessLock.unlock()
    resolve(true)
  }

  static func setClipboardPasteTargetEnabled(_ enabled: Bool) {
    clipboardPasteTargetEnabled = enabled
  }

  // Only handle paste in the active main chat editor.
  static func consumeClipboardAttachmentPasteShortcut() -> Bool {
    guard clipboardPasteTargetEnabled, let window = NSApp.keyWindow, !(window is NSPanel) else { return false }
    do {
      let board = NSPasteboard.general
      let items = try pasteboardAttachments(board)
      if items.isEmpty {
        guard let text = board.string(forType: .string), !text.isEmpty else { return false }
        if let editor = window.firstResponder as? NSTextView, editor.isEditable {
          editor.insertText(text, replacementRange: editor.selectedRange())
        } else {
          NotificationCenter.default.post(name: Notification.Name("OmiClipboardPaste"), object: nil, userInfo: ["text": text])
        }
        return true
      }
      NotificationCenter.default.post(
        name: Notification.Name("OmiClipboardPaste"),
        object: nil,
        userInfo: ["items": items.map(\.bridgeValue)]
      )
      return true
    } catch {
      NotificationCenter.default.post(name: Notification.Name("OmiClipboardPaste"), object: nil, userInfo: ["error": error.localizedDescription])
      return true
    }
  }

  private static func pasteboardAttachments(_ pasteboard: NSPasteboard) throws -> [OmiAttachment] {
    let readURLs = (pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [NSURL])?.map { $0 as URL } ?? []
    let propertyURLs = (pasteboard.propertyList(forType: .fileURL) as? [String])?.compactMap(URL.init(string:)) ?? []
    let filenameURLs = (pasteboard.propertyList(forType: NSPasteboard.PasteboardType("NSFilenamesPboardType")) as? [String])?.map { URL(fileURLWithPath: $0) } ?? []
    var seen = Set<String>()
    let urls = (readURLs + propertyURLs + filenameURLs).filter {
      $0.isFileURL && seen.insert($0.standardizedFileURL.path).inserted && FileManager.default.fileExists(atPath: $0.path)
    }
    if !urls.isEmpty { return Array(urls.prefix(6)).map(OmiAttachment.describe) }

    if let text = pasteboard.string(forType: .string), !text.isEmpty,
       pasteboard.availableType(from: [.html, .rtf]) != nil { return [] }
    var pastedImage: NSImage?
    let imageTypes = (pasteboard.types ?? []).filter { UTType($0.rawValue)?.conforms(to: .image) == true }
    for type in imageTypes {
      if let data = pasteboard.data(forType: type), let image = NSImage(data: data) {
        pastedImage = image
        break
      }
    }
    if pastedImage == nil && pasteboard.string(forType: .string) == nil {
      pastedImage = (pasteboard.readObjects(forClasses: [NSImage.self], options: nil) as? [NSImage])?.first
    }
    guard let image = pastedImage,
          let tiff = image.tiffRepresentation,
          let bitmap = NSBitmapImageRep(data: tiff),
          let png = bitmap.representation(using: .png, properties: [:]) else { return [] }
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent("OmiPastedAttachments", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let url = directory.appendingPathComponent("image-\(UUID().uuidString).png")
    try png.write(to: url, options: .atomic)
    return [OmiAttachment.describe(url)]
  }

  private static func desktopAccess() -> (screen: Bool, input: Bool) {
    (CGPreflightScreenCaptureAccess(), AXIsProcessTrusted() && CGPreflightPostEventAccess())
  }

  private static func sendPointerEvent(_ type: CGEventType, at point: CGPoint, button: CGMouseButton = .left, flags: CGEventFlags = []) -> Bool {
    guard let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: button) else { return false }
    if type == .mouseMoved && CGWarpMouseCursorPosition(point) != .success { return false }
    event.flags = flags
    event.post(tap: .cghidEventTap)
    return true
  }

  // Only run from the local settings button. Do not click, type, save a frame,
  // start a model or change access for a chat session.
  @MainActor private static func checkPointer() async -> String {
    guard NSEvent.pressedMouseButtons == 0, let origin = CGEvent(source: nil)?.location else { return "Retry" }
    let target = [12.0, -12.0].map { CGPoint(x: origin.x + $0, y: origin.y) }
      .first { point in NSScreen.screens.contains { screen in
        guard let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else { return false }
        let bounds = CGDisplayBounds(id.uint32Value)
        return bounds.contains(origin) && bounds.contains(point)
      } }
    func reached(_ point: CGPoint) -> Bool {
      guard let current = CGEvent(source: nil)?.location else { return false }
      return hypot(current.x - point.x, current.y - point.y) <= 1.5
    }
    guard let target, sendPointerEvent(.mouseMoved, at: target) else { return "Failed" }
    try? await Task.sleep(nanoseconds: 100_000_000)
    // Do not fight a user who has already moved the pointer.
    guard reached(target), NSEvent.pressedMouseButtons == 0 else { return "Retry" }
    guard sendPointerEvent(.mouseMoved, at: origin) else { return "Failed" }
    try? await Task.sleep(nanoseconds: 80_000_000)
    return reached(origin) ? "Passed" : "Retry"
  }

  @objc(testDesktopAccess:rejecter:)
  func testDesktopAccess(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      let access = Self.desktopAccess()
      var screen = "Permission required"
      if access.screen {
        screen = "Failed"
        do {
          let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
          if let display = content.displays.first {
            let filter = SCContentFilter(display: display, excludingWindows: [])
            let config = SCStreamConfiguration()
            config.width = 64
            config.height = 64
            let frame = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
            if frame.width > 0 && frame.height > 0 { screen = "Passed" }
          }
        } catch { screen = "Failed" }
      }
      let mouse = access.input ? await Self.checkPointer() : "Permission required"
      resolve(["screen": screen, "mouse": mouse])
    }
  }

  @objc(desktopPermissionStatus:rejecter:)
  func desktopPermissionStatus(resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let access = Self.desktopAccess()
    resolve(["screen": access.screen, "input": access.input])
  }

  @objc(openDesktopPrivacySettings:resolver:rejecter:)
  func openDesktopPrivacySettings(_ pane: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      // Request access only after a click on the corresponding settings row.
      let access = Self.desktopAccess()
      if pane == "screen", !access.screen, CGRequestScreenCaptureAccess() {
        resolve(true)
        return
      }
      if pane == "input", !access.input, CGRequestPostEventAccess(), AXIsProcessTrusted() {
        resolve(true)
        return
      }
      let anchor = pane == "screen" ? "Privacy_ScreenCapture" : "Privacy_Accessibility"
      guard let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?\(anchor)"),
            NSWorkspace.shared.open(url) else {
        reject("desktop_privacy_settings", "Open System Settings → Privacy & Security.", nil)
        return
      }
      resolve(true)
    }
  }

  @objc(sendPhoneDraft:channel:resolver:rejecter:)
  func sendPhoneDraft(_ text: String, channel: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.companionQueue.async {
      guard Self.companionProcess?.isRunning == true, let dir = Self.companionActivityDirectory,
            !channel.isEmpty, text.count <= 2000,
            let data = try? Data(contentsOf: dir.appendingPathComponent("activity.json")),
            let activity = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            activity["screen"] as? String == "chat", activity["channel"] as? String == channel else {
        reject("typing_closed", "Reopen shared typing on the paired phone.", nil)
        return
      }
      do {
        let body = try JSONSerialization.data(withJSONObject: ["text": text, "channel": channel, "created": Date().timeIntervalSince1970])
        try body.write(to: dir.appendingPathComponent("mac-draft.json"), options: .atomic)
        resolve(true)
      } catch { reject("typing_failed", "Could not share this draft.", error) }
    }
  }

  @objc(saveProjectItem:day:kind:content:resolver:rejecter:)
  func saveProjectItem(_ workspace: String, day: String, kind: String, content: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .utility).async {
      do {
        guard day.range(of: #"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z"#, options: .regularExpression) != nil,
              ["chat","image","review"].contains(kind) else { throw CocoaError(.fileWriteInvalidFileName) }
        let local = workspace.isEmpty && kind == "image"
        var directory = local
          ? try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
          : try Self.workspaceFileURL(workspace, relativePath: "")
        for component in ["Omi", day] {
          directory.appendPathComponent(component, isDirectory: true)
          if !FileManager.default.fileExists(atPath: directory.path) {
            do { try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false) }
            catch let error as CocoaError where error.code == .fileWriteFileExists {}
          }
          let values = try directory.resourceValues(forKeys: [.isSymbolicLinkKey,.isDirectoryKey])
          guard values.isSymbolicLink == false, values.isDirectory == true else { throw CocoaError(.fileWriteNoPermission) }
        }
        let file = directory.appendingPathComponent(kind + "-" + UUID().uuidString).appendingPathExtension(kind == "image" ? "png" : "json")
        let data: Data
        if kind == "image" {
          guard let bytes = Data(base64Encoded: content), bytes.starts(with: [137,80,78,71,13,10,26,10]) else { throw CocoaError(.fileReadCorruptFile) }
          data = bytes
        } else { data = Data(content.utf8) }
        try data.write(to: file, options: .withoutOverwriting)
        resolve(file.absoluteString)
      } catch { reject("project_save", "Could not save the dated project copy. " + error.localizedDescription, error) }
    }
  }

  @objc(phoneUpdates:rejecter:)
  func phoneUpdates(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.companionQueue.async {
      let history = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".omi/companion-history.json")
      let activity = Self.companionProcess?.isRunning == true
        ? Self.companionActivityDirectory?.appendingPathComponent("activity.json") : nil
      resolve([
        "history": (try? String(contentsOf: history, encoding: .utf8)) as Any? ?? NSNull(),
        "activity": activity.flatMap { url -> String? in
          guard let modified = try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
                modified.timeIntervalSinceNow > -15 else { return nil }
          return try? String(contentsOf: url, encoding: .utf8)
        } as Any? ?? NSNull(),
      ])
    }
  }

  @objc(phonePairingActive:rejecter:)
  func phonePairingActive(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.companionQueue.async { resolve(Self.companionProcess?.isRunning ?? false) }
  }

  @objc(startPhonePairing:screen:shareActivity:resolver:rejecter:)
  func startPhonePairing(_ model: String, screen: Bool, shareActivity: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.companionQueue.async {
      Self.stopCompanion()
      guard let script = Bundle.main.url(forResource: "host", withExtension: "py") else {
        reject("companion_missing", "Rebuild Omi to include the phone companion.", nil)
        return
      }
      let venv = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".omi/companion-venv/bin/python").path
      guard let python = [venv, "/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"]
        .first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
        reject("companion_python", "Install Python 3 and the Omi companion wireless requirements.", nil)
        return
      }
      let process = Process()
      let stdin = Pipe()
      let stdout = Pipe()
      process.executableURL = URL(fileURLWithPath: python)
      process.arguments = ["-B", "-u", script.path, "--wireless", "--app-pipe", "--model=\(model)"]
      process.standardInput = stdin
      process.standardOutput = stdout
      process.standardError = FileHandle.nullDevice
      do {
        if screen { process.arguments?.append("--screen") }
        if shareActivity {
          let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
          try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
          Self.companionActivityDirectory = directory
          process.arguments?.append(contentsOf: ["--activity-file", directory.appendingPathComponent("activity.json").path])
        }
        try process.run()
        Self.companionInput = stdin.fileHandleForWriting
        Self.companionProcess = process
        var line = Data()
        while line.count < 4096, let byte = try stdout.fileHandleForReading.read(upToCount: 1), !byte.isEmpty {
          if byte.first == 10 { break }
          line.append(byte)
        }
        let config = try JSONSerialization.jsonObject(with: line) as? [String: Any]
        if let message = config?["error"] as? String {
          Self.stopCompanion()
          reject("companion_setup", message, nil)
          return
        }
        guard let code = config?["code"] as? String, let qr = Self.pairingQR(code) else {
          Self.stopCompanion()
          reject("companion_start", "The companion host could not start. Check your local network.", nil)
          return
        }
        resolve(["code": code, "qr": qr, "expiresIn": 120])
      } catch {
        Self.stopCompanion()
        reject("companion_start", "Could not start the companion host. Check Python and your local network.", error)
      }
    }
  }

  @objc(stopPhonePairing:rejecter:)
  func stopPhonePairing(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Self.companionQueue.async {
      Self.stopCompanion()
      resolve(true)
    }
  }

  private static func stopCompanion() {
    try? companionInput?.close()
    companionInput = nil
    if let process = companionProcess, process.isRunning { process.terminate() }
    companionProcess = nil
    if let directory = companionActivityDirectory { try? FileManager.default.removeItem(at: directory) }
    companionActivityDirectory = nil
  }

  @objc(androidMirror:pin:resolver:rejecter:)
  func androidMirror(_ address: String, pin: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let fields = address.split(separator: ":", omittingEmptySubsequences: false)
    let octets = fields.first?.split(separator: ".", omittingEmptySubsequences: false) ?? []
    let ip = octets.compactMap { UInt8($0) }
    guard fields.count == 2, octets.count == 4, ip.count == 4, let port = UInt16(fields[1]), port > 0,
          ip[0] == 10 || (ip[0] == 172 && (16...31).contains(ip[1])) || (ip[0] == 192 && ip[1] == 168),
          pin.isEmpty || pin.range(of: "^[0-9]{6}$", options: .regularExpression) != nil else {
      reject("mirror_address", "Enter the private IPv4 address and port shown under Wireless debugging.", nil)
      return
    }
    let destination = ip.map(String.init).joined(separator: ".") + ":" + String(port)
    Self.mirrorQueue.async {
      let locations = ["/opt/homebrew/bin", "/usr/local/bin"]
      func executable(_ name: String) -> String? {
        locations.map { $0 + "/" + name }.first(where: { FileManager.default.isExecutableFile(atPath: $0) })
      }
      guard let adb = executable("adb"), !pin.isEmpty || executable("scrcpy") != nil else {
        reject("mirror_tools", "Install the tools with brew install scrcpy and brew install --cask android-platform-tools.", nil)
        return
      }
      let command = Process()
      command.executableURL = URL(fileURLWithPath: adb)
      command.arguments = [pin.isEmpty ? "connect" : "pair", destination]
      let input = Pipe()
      let output = Pipe()
      command.standardInput = input
      command.standardOutput = output
      command.standardError = output
      let timedOut = DispatchWorkItem { if command.isRunning { command.terminate() } }
      do {
        try command.run()
        defer { timedOut.cancel() }
        DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + 12, execute: timedOut)
        if !pin.isEmpty { try input.fileHandleForWriting.write(contentsOf: Data((pin + "\n").utf8)) }
        try input.fileHandleForWriting.close()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        command.waitUntilExit()
        let outputText = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        let result = outputText.lowercased()
        if !pin.isEmpty {
          guard command.terminationStatus == 0 && result.contains("successfully paired") else {
            let detail = outputText.isEmpty ? "ADB exited with status \(command.terminationStatus)." : String(outputText.prefix(360))
            reject("mirror_pair", "Android pairing failed: \(detail) Open a fresh ‘Pair device with pairing code’ dialog and use its IP:port and six-digit code.", nil)
            return
          }
          resolve("Android paired. Now use the address on the main Wireless debugging screen.")
          return
        }
        guard command.terminationStatus == 0, result.contains("connected to"), let path = executable("scrcpy") else {
          let detail = outputText.isEmpty ? "ADB exited with status \(command.terminationStatus)." : String(outputText.prefix(360))
          reject("mirror_connect", "ADB could not connect to \(destination): \(detail) Use the current IP:port from Android’s main Wireless debugging screen and check that both devices can reach each other on Wi-Fi.", nil)
          return
        }
        let mirror = Process()
        mirror.executableURL = URL(fileURLWithPath: path)
        mirror.arguments = ["--serial", destination, "--window-title", "Omi · Android", "--max-size", "1280", "--no-audio"]
        mirror.environment = ProcessInfo.processInfo.environment.merging(["ADB": adb]) { _, value in value }
        try mirror.run()
        resolve("Opened the Android screen in a scrcpy window.")
      } catch {
        if command.isRunning { command.terminate() }
        reject("mirror_launch", error.localizedDescription, error)
      }
    }
  }

  private static func pairingQR(_ code: String) -> String? {
    let filter = CIFilter.qrCodeGenerator()
    filter.message = Data(code.utf8)
    guard let qr = filter.outputImage else { return nil }
    let border = qr.extent.insetBy(dx: -4, dy: -4)
    let bordered = qr.composited(over: CIImage(color: .white).cropped(to: border))
    let scaled = bordered.transformed(by: CGAffineTransform(scaleX: 8, y: 8))
    guard let image = CIContext().createCGImage(scaled, from: scaled.extent),
          let data = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else { return nil }
    return "data:image/png;base64," + data.base64EncodedString()
  }

  @objc(runAppAction:control:text:submit:resolver:rejecter:)
  func runAppAction(_ app: String, control: String, text: String, submit: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard app.count <= 80, control.count <= 120, submit.count <= 120, text.utf16.count <= 4000,
          !control.isEmpty || !text.isEmpty, submit.isEmpty || !text.isEmpty else {
      reject("app_action_input", "Use a short app or control name and up to 4,000 characters of text.", nil)
      return
    }
    let accessibilityOptions = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
    guard AXIsProcessTrustedWithOptions(accessibilityOptions) else {
      reject("app_access", "Allow Omi in System Settings → Privacy & Security → Accessibility, then retry the command.", nil)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async {
      let name = app.caseInsensitiveCompare("Chrome") == .orderedSame ? "Google Chrome" : app
      guard let url = Self.findApplication(named: name),
            let id = Bundle(url: url)?.bundleIdentifier, id != Bundle.main.bundleIdentifier,
            !["com.apple.systempreferences", "com.apple.SecurityAgent", "com.apple.Terminal", "com.googlecode.iterm2", "com.apple.ScriptEditor2"].contains(id) else {
        reject("app_target", "Choose an installed app with accessible controls, such as TextEdit or Calculator.", nil)
        return
      }
      DispatchQueue.main.async {
        NSWorkspace.shared.openApplication(at: url, configuration: .init()) { runningApp, error in
          guard let runningApp, error == nil else { reject("app_action_launch", "Could not open \(app).", error); return }
          Self.appActionQueue.async {
            do { resolve(try AccessibleApp(pid: runningApp.processIdentifier).perform(appName: name, control: control, text: text, submit: submit)) }
            catch { reject("app_action_control", error.localizedDescription, error) }
          }
        }
      }
    }
  }

  @objc(inspectComputerApp:resolver:rejecter:)
  func inspectComputerApp(_ app: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard !app.isEmpty, app.count <= 80, app.rangeOfCharacter(from: .controlCharacters) == nil else {
      reject("computer_inspect_input", "Choose an app name up to 80 characters.", nil)
      return
    }
    let accessibilityOptions = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
    guard AXIsProcessTrustedWithOptions(accessibilityOptions) else {
      reject("app_access", "Allow Omi in System Settings → Privacy & Security → Accessibility, then retry the task.", nil)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async {
      let name = app.caseInsensitiveCompare("Chrome") == .orderedSame ? "Google Chrome" : app
      guard let url = Self.findApplication(named: name),
            let id = Bundle(url: url)?.bundleIdentifier, id != Bundle.main.bundleIdentifier else {
        reject("computer_inspect_target", "Choose an installed app with accessible controls, such as Safari, Chrome, Mail, or Finder.", nil)
        return
      }
      DispatchQueue.main.async {
        NSWorkspace.shared.openApplication(at: url, configuration: .init()) { runningApp, error in
          guard let runningApp, error == nil else { reject("computer_inspect_launch", "Could not open \(name).", error); return }
          Self.appActionQueue.async {
            do { resolve(try AccessibleApp(pid: runningApp.processIdentifier).snapshot(appName: name)) }
            catch { reject("computer_inspect", error.localizedDescription, error) }
          }
        }
      }
    }
  }

  @objc(sendWhatsAppMessage:message:resolver:rejecter:)
  func sendWhatsAppMessage(_ recipient: String, message: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard AXIsProcessTrusted() else {
      reject("app_access", "Allow Omi in System Settings → Privacy & Security → Accessibility, then retry the command.", nil)
      return
    }
    guard !recipient.isEmpty, recipient.count <= 80, recipient.rangeOfCharacter(from: .controlCharacters) == nil,
          !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, message.utf16.count <= 4000 else {
      reject("whatsapp_send_input", "Use the exact chat name or full phone number and up to 4,000 characters of text.", nil)
      return
    }
    DispatchQueue.main.async {
      let workspace = NSWorkspace.shared
      guard let url = workspace.urlForApplication(withBundleIdentifier: "net.whatsapp.WhatsApp") else {
        reject("whatsapp_missing", "Install WhatsApp for Mac and sign in first.", nil)
        return
      }
      workspace.openApplication(at: url, configuration: .init()) { app, error in
        guard let app, error == nil else { reject("whatsapp_launch", "Could not open WhatsApp.", error); return }
        Self.appActionQueue.async {
          do { resolve(try AccessibleApp(pid: app.processIdentifier).sendWhatsAppMessage(to: recipient, message: message)) }
          catch { reject("whatsapp_send", error.localizedDescription, error) }
        }
      }
    }
  }

  @objc(getLaunchAtLogin:rejecter:)
  func getLaunchAtLogin(resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(SMAppService.mainApp.status == .enabled)
  }

  @objc(setLaunchAtLogin:resolver:rejecter:)
  func setLaunchAtLogin(_ enabled: Bool, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    do {
      if enabled { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
      resolve(SMAppService.mainApp.status == .enabled)
    } catch { reject("login_item", "Could not update Omi’s login item: \(error.localizedDescription)", error) }
  }

  @objc(requestNotificationPermission:rejecter:)
  func requestNotificationPermission(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
      if let error { reject("notifications", error.localizedDescription, error) } else { resolve(granted) }
    }
  }

  @objc(postNotification:body:)
  func postNotification(_ title: String, body: String) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
  }

  @objc(openComputerTarget:url:resolver:rejecter:)
  func openComputerTarget(_ target: String, url urlString: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let name = target.trimmingCharacters(in: .whitespacesAndNewlines)
    let normalized = name.lowercased()
    let browser = normalized.isEmpty || ["web", "internet", "browser", "default browser"].contains(normalized)
    let appName = normalized == "chrome" ? "Google Chrome" : name
    var destination: URL?
    if !urlString.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      let raw = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
      destination = URL(string: raw.contains("://") ? raw : "https://\(raw)")
      let scheme = destination?.scheme?.lowercased() ?? ""
      guard destination != nil, ["http", "https", "facetime"].contains(scheme) else {
        reject("computer_url", "Use a website address or a supported FaceTime call link.", nil)
        return
      }
      if scheme == "facetime" {
        let rawRecipient = String(raw.dropFirst("facetime://".count))
        guard raw.lowercased().hasPrefix("facetime://"), rawRecipient.range(of: #"^[+A-Za-z0-9@._-]{7,254}$"#, options: .regularExpression) != nil else {
          reject("computer_url", "Enter a valid phone number or email address for FaceTime.", nil)
          return
        }
      }
    } else if browser {
      destination = URL(string: "https://www.google.com")
    }

    guard browser || !appName.isEmpty else {
      reject("computer_target", "Name an app to open.", nil)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async {
      let browserID = appName.lowercased() == "google chrome" ? "com.google.Chrome"
        : appName.lowercased() == "safari" ? "com.apple.Safari" : nil
      let applicationURL = browser ? nil : (browserID.flatMap { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) } ?? Self.findApplication(named: appName))
      if !browser && applicationURL == nil {
        reject("computer_app_missing", "Could not find \(appName) in Applications. Check the app name and try again.", nil)
        return
      }
      DispatchQueue.main.async {
        let workspace = NSWorkspace.shared
        let configuration = NSWorkspace.OpenConfiguration()
        if let destination, let applicationURL {
          workspace.open([destination], withApplicationAt: applicationURL, configuration: configuration) { _, error in
            if let error { reject("computer_open", "Could not open \(appName): \(error.localizedDescription)", error) }
            else { resolve(true) }
          }
        } else if let destination {
          workspace.open(destination) ? resolve(true) : reject("computer_open", "macOS could not open the default browser.", nil)
        } else if let applicationURL {
          workspace.openApplication(at: applicationURL, configuration: configuration) { _, error in
            if let error { reject("computer_open", "Could not open \(appName): \(error.localizedDescription)", error) }
            else { resolve(true) }
          }
        }
      }
    }
  }

  private static func findApplication(named name: String) -> URL? {
    guard !name.contains("/"), !name.contains(":") else { return nil }
    let wanted = name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
    if Bundle.main.bundleURL.pathExtension == "app",
       Bundle.main.bundleURL.deletingPathExtension().lastPathComponent
         .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current) == wanted {
      return Bundle.main.bundleURL
    }
    let roots = ["/Applications", "/System/Applications", "\(NSHomeDirectory())/Applications"]
    for root in roots + ["/System/Applications/Utilities", "/System/Library/CoreServices"] {
      let url = URL(fileURLWithPath: root, isDirectory: true).appendingPathComponent("\(name).app")
      if FileManager.default.fileExists(atPath: url.path) { return url }
    }
    for root in roots {
      guard let entries = FileManager.default.enumerator(at: URL(fileURLWithPath: root), includingPropertiesForKeys: nil, options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { continue }
      for case let url as URL in entries where url.pathExtension == "app" {
        let fileName = url.deletingPathExtension().lastPathComponent.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
        let displayName = (Bundle(url: url)?.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? Bundle(url: url)?.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "").folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
        if fileName == wanted || displayName == wanted { return url }
      }
    }
    return nil
  }

  @objc(controlBrowserTabs:action:resolver:rejecter:)
  func controlBrowserTabs(_ target: String, action: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let browser: BrowserTabCommand.Browser
    switch target {
    case "Google Chrome": browser = .chrome
    case "Safari": browser = .safari
    default:
      reject("browser_target", "Choose Google Chrome or Safari.", nil)
      return
    }
    let copies = action.hasPrefix("new:") ? Int(action.dropFirst(4)) ?? 0 : 1
    guard (1...12).contains(copies),
          let action = BrowserTabCommand.Action(rawValue: action.hasPrefix("new:") ? "new" : action) else {
      reject("browser_action", "Choose a supported browser tab action.", nil)
      return
    }
    if action != .new,
       NSRunningApplication.runningApplications(withBundleIdentifier: browser.rawValue).isEmpty {
      resolve(0)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async {
      let process = Process()
      process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
      process.arguments = ["-e", BrowserTabCommand(browser: browser, action: action, copies: copies).script]
      let output = Pipe()
      process.standardOutput = output
      process.standardError = output
      do {
        try Self.launchCodingProcess(process)
        defer { Self.clearCodingProcess(process) }
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let response = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        if process.terminationStatus == 0, let count = Int(response) { resolve(count) }
        else if response.contains("-1743") || response.contains("-1744") {
          reject("browser_access", "Allow Omi to control \(target) in System Settings → Privacy & Security → Automation, then try again.", nil)
        } else if response.contains("-1712") {
          reject("browser_timeout", "\(target) took too long to respond. Bring its window to the front and try again.", nil)
        } else if response.contains("-600") || response.contains("-10814") {
          reject("browser_missing", "Open \(target) and try again.", nil)
        } else {
          reject("browser_action", "\(target) did not complete the tab command. Open a browser window and try again.", nil)
        }
      } catch {
        reject("browser_launch", "Could not start the browser tab command.", error)
      }
    }
  }

  @objc(openLocalItem:reveal:resolver:rejecter:)
  func openLocalItem(_ path: String, reveal: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let expandedPath = (path as NSString).expandingTildeInPath
    guard expandedPath.hasPrefix("/"), !expandedPath.contains("\0") else {
      reject("local_path", "Enter an absolute file or folder path.", nil)
      return
    }
    let url = URL(fileURLWithPath: expandedPath).standardizedFileURL
    DispatchQueue.global(qos: .userInitiated).async {
      guard FileManager.default.fileExists(atPath: url.path) else {
        reject("local_item_missing", "Could not find that file or folder. Check its path and try again.", nil)
        return
      }
      DispatchQueue.main.async {
        if reveal {
          resolve(NSWorkspace.shared.selectFile(url.path, inFileViewerRootedAtPath: url.deletingLastPathComponent().path))
        } else {
          resolve(NSWorkspace.shared.open(url))
        }
      }
    }
  }

  @objc(openWhatsAppChat:resolver:rejecter:)
  func openWhatsAppChat(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, name.count <= 80, name.rangeOfCharacter(from: .controlCharacters) == nil else {
      reject("whatsapp_name", "Enter the name of a WhatsApp chat.", nil)
      return
    }
    guard AXIsProcessTrusted() else {
      reject("whatsapp_access", "Allow Omi in System Settings → Privacy & Security → Accessibility, then try again.", nil)
      return
    }
    DispatchQueue.main.async {
      let workspace = NSWorkspace.shared
      guard let url = workspace.urlForApplication(withBundleIdentifier: "net.whatsapp.WhatsApp") else {
        reject("whatsapp_missing", "Install WhatsApp for Mac to open a chat by name.", nil)
        return
      }
      workspace.openApplication(at: url, configuration: .init()) { app, error in
        guard let app, error == nil else {
          reject("whatsapp_launch", "Could not open WhatsApp.", error)
          return
        }
        Self.appActionQueue.async {
          do { resolve(try AccessibleApp(pid: app.processIdentifier).openWhatsAppChat(name)) }
          catch { reject("whatsapp_search", error.localizedDescription, error) }
        }
      }
    }
  }

  @objc(callWhatsAppChat:callKind:resolver:rejecter:)
  func callWhatsAppChat(_ name: String, callKind: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty, name.count <= 80, name.rangeOfCharacter(from: .controlCharacters) == nil,
          ["voice", "video"].contains(callKind) else {
      reject("whatsapp_call", "Enter the name of a WhatsApp chat and choose a voice or video call.", nil)
      return
    }
    guard AXIsProcessTrusted() else {
      reject("whatsapp_access", "Allow Omi in System Settings → Privacy & Security → Accessibility, then try again.", nil)
      return
    }
    DispatchQueue.main.async {
      let workspace = NSWorkspace.shared
      guard let url = workspace.urlForApplication(withBundleIdentifier: "net.whatsapp.WhatsApp") else {
        reject("whatsapp_missing", "Install WhatsApp for Mac to place a WhatsApp call.", nil)
        return
      }
      workspace.openApplication(at: url, configuration: .init()) { app, error in
        guard let app, error == nil else {
          reject("whatsapp_launch", "Could not open WhatsApp.", error)
          return
        }
        Self.appActionQueue.async {
          do { resolve(try AccessibleApp(pid: app.processIdentifier).callWhatsAppChat(name, callKind: callKind)) }
          catch { reject("whatsapp_call", error.localizedDescription, error) }
        }
      }
    }
  }

  private static let appActionQueue = DispatchQueue(label: "org.omi.app-actions", qos: .userInitiated)

  @objc(openWhatsAppDraft:message:resolver:rejecter:)
  func openWhatsAppDraft(_ phone: String, message: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard phone.range(of: #"\A[1-9][0-9]{7,14}\z"#, options: .regularExpression) != nil,
          !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, message.utf16.count <= 4000 else {
      reject("whatsapp_draft", "Use a phone number with its country code and a message up to 4,000 characters.", nil)
      return
    }
    var components = URLComponents()
    components.scheme = "whatsapp"
    components.host = "send"
    let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
    components.percentEncodedQueryItems = [URLQueryItem(name: "phone", value: phone), URLQueryItem(name: "text", value: message)].map {
      URLQueryItem(name: $0.name, value: $0.value?.addingPercentEncoding(withAllowedCharacters: unreserved))
    }
    guard let draft = components.url else {
      reject("whatsapp_draft", "Could not build the WhatsApp draft link.", nil)
      return
    }
    DispatchQueue.main.async {
      let workspace = NSWorkspace.shared
      guard let app = workspace.urlForApplication(withBundleIdentifier: "net.whatsapp.WhatsApp") else {
        reject("whatsapp_missing", "Install WhatsApp for Mac and sign in to open a draft.", nil)
        return
      }
      workspace.open([draft], withApplicationAt: app, configuration: .init()) { opened, error in
        if let error { reject("whatsapp_draft", "WhatsApp could not open the draft link. \(error.localizedDescription)", error) }
        else { resolve(opened != nil) }
      }
    }
  }

  @objc(setSecret:value:resolver:rejecter:)
  func setSecret(_ key: String, value: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Omi", kSecAttrAccount as String: key]
    SecItemDelete(query as CFDictionary)
    var item = query
    item[kSecValueData as String] = Data(value.utf8)
    item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    let status = SecItemAdd(item as CFDictionary, nil)
    if status == errSecSuccess { resolve(true) } else { reject("keychain_write", "Could not save this API key in macOS Keychain (\(status)).", nil) }
  }

  @objc(getSecret:resolver:rejecter:)
  func getSecret(_ key: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Omi", kSecAttrAccount as String: key, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecSuccess, let data = result as? Data { resolve(String(data: data, encoding: .utf8)) }
    else if status == errSecItemNotFound { resolve(nil) }
    else { reject("keychain_read", "Could not read this API key from macOS Keychain (\(status)).", nil) }
  }

  @objc(deleteSecret:resolver:rejecter:)
  func deleteSecret(_ key: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Omi", kSecAttrAccount as String: key]
    let status = SecItemDelete(query as CFDictionary)
    if status == errSecSuccess || status == errSecItemNotFound { resolve(true) }
    else { reject("keychain_delete", "Could not delete this API key from macOS Keychain (\(status)).", nil) }
  }

  @objc(ensureLocalOllama:rejecter:)
  func ensureLocalOllama(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    Task { @MainActor in
      let versionURL = URL(string: "http://127.0.0.1:11434/api/version")!
      let request = URLRequest(url: versionURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 1)
      func isReady() async -> Bool {
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let body = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let version = body["version"] as? String else { return false }
        return !version.isEmpty
      }
      if await isReady() { resolve(true); return }
      let workspace = NSWorkspace.shared
      guard let app = workspace.urlForApplication(withBundleIdentifier: "com.electron.ollama")
        ?? workspace.urlForApplication(withBundleIdentifier: "com.ollama.ollama") else {
        reject("ollama_missing", "Install or open Ollama to use your local model.", nil)
        return
      }
      let configuration = NSWorkspace.OpenConfiguration()
      configuration.activates = false
      configuration.addsToRecentItems = false
      do {
        _ = try await workspace.openApplication(at: app, configuration: configuration)
        let deadline = ContinuousClock.now + .seconds(12)
        repeat {
          if await isReady() { resolve(true); return }
          try await Task.sleep(for: .milliseconds(350))
        } while ContinuousClock.now < deadline
        reject("ollama_unavailable", "Ollama opened, but its local model server did not respond. Open Ollama and try again.", nil)
      } catch {
        reject("ollama_launch", "Omi couldn’t start Ollama. Open Ollama and try again.", error)
      }
    }
  }

  @objc(copyText:resolver:rejecter:)
  func copyText(_ text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let pasteboard = NSPasteboard.general
      pasteboard.clearContents()
      resolve(pasteboard.setString(text, forType: .string))
    }
  }

  @objc(getPreference:resolver:rejecter:)
  func getPreference(_ key: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(UserDefaults.standard.string(forKey: "omi.\(key)"))
  }

  @objc(setPreference:value:resolver:rejecter:)
  func setPreference(_ key: String, value: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    if key == "browserCorrection" {
      guard ["Google Chrome","Safari","system"].contains(value) else { resolve(false); return }
      do {
        let dir = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
          .appendingPathComponent("Omi/Corrections/browser", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let note = "# Browser correction\n\nAt approval, the chosen browser for unspecified links was \(value). Current Settings take precedence. Explicit requests always win. Never replay failed actions.\n"
        try note.write(to: dir.appendingPathComponent("SKILL.md"), atomically: true, encoding: .utf8)
        UserDefaults.standard.set(value, forKey: "omi.preferredBrowser")
        resolve(true)
      } catch { reject("browser_note", "Could not save the local correction.", error) }
      return
    }
    UserDefaults.standard.set(value, forKey: "omi.\(key)")
    resolve(true)
  }

  @objc(getMiniVisible:rejecter:)
  func getMiniVisible(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(NSApp.windows.first(where: { $0.title == "Omi mini" })?.isVisible ?? false) }
  }

  @objc(setMiniVisible:resolver:rejecter:)
  func setMiniVisible(_ visible: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { resolve(false); return }
      UserDefaults.standard.set(!visible,forKey:"omi.miniHidden")
      if visible { window.orderFrontRegardless() } else { window.orderOut(nil) }
      resolve(true)
    }
  }

  @objc(dashPreview:rejecter:)
  func dashPreview(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let data = DashArt.image?.tiffRepresentation,
            let png = NSBitmapImageRep(data: data)?.representation(using: .png, properties: [:])
      else { resolve(nil); return }
      resolve("data:image/png;base64," + png.base64EncodedString())
    }
  }

  @objc(setMiniSize:resolver:rejecter:)
  func setMiniSize(_ size: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let requested = size.doubleValue
    guard [190.0, 250.0, 320.0].contains(requested) else {
      reject("mini_size", "Choose small, medium, or large.", nil)
      return
    }
    UserDefaults.standard.set(requested, forKey: "omi.miniSize")
    DispatchQueue.main.async {
      NotificationCenter.default.post(name: Notification.Name("OmiMiniSizeChanged"), object: nil, userInfo: ["size": NSNumber(value: requested)])
      resolve(true)
    }
  }

  @objc(selectWorkspace:rejecter:)
  func selectWorkspace(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let picker = NSOpenPanel()
      picker.title = "Choose an Omi workspace"
      picker.message = "Select a folder to use as your workspace."
      picker.canChooseFiles = false
      picker.canChooseDirectories = true
      picker.allowsMultipleSelection = false
      picker.begin { response in
        guard response == .OK, let url = picker.url else { resolve(nil); return }
        _ = url.startAccessingSecurityScopedResource()
        resolve(url.path)
      }
    }
  }

  @objc(selectAttachments:rejecter:)
  func selectAttachments(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      OmiAttachment.pick { items in resolve(items.map(\.bridgeValue)) }
    }
  }

  @objc(pasteAttachments:rejecter:)
  func pasteAttachments(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do { resolve(try Self.pasteboardAttachments(.general).map(\.bridgeValue)) }
      catch { reject("attachment_paste", "Could not read the pasted image, file, or folder. \(error.localizedDescription)", error) }
    }
  }

  @objc(readClipboard:rejecter:)
  func readClipboard(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do {
        let pasteboard = NSPasteboard.general
        let items = try Self.pasteboardAttachments(pasteboard)
        let text = items.isEmpty ? pasteboard.string(forType: .string) : nil
        resolve(["items": items.map(\.bridgeValue), "text": text as Any? ?? NSNull()])
      } catch { reject("clipboard_read", "Could not read the clipboard. \(error.localizedDescription)", error) }
    }
  }

  @objc(setClipboardPasteTarget:resolver:rejecter:)
  func setClipboardPasteTarget(_ enabled: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      Self.setClipboardPasteTargetEnabled(enabled)
      resolve(true)
    }
  }

  @objc(createWorkspaceFile:name:text:resolver:rejecter:)
  func createWorkspaceFile(_ workspace: String, name: String, text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let allowedExtensions = ["txt", "md", "csv", "json"]
    guard workspace.hasPrefix("/"), !workspace.contains("\0"), name.utf8.count <= 240,
          name.range(of: #"\A[\p{L}\p{N} _.-]+\z"#, options: .regularExpression) != nil,
          !name.hasPrefix("."), allowedExtensions.contains((name as NSString).pathExtension.lowercased()),
          text.utf8.count <= 64_000 else {
      reject("file_create_input", "Use a text, Markdown, CSV, or JSON filename and up to 64 KB of text.", nil)
      return
    }
    let file = URL(fileURLWithPath: workspace, isDirectory: true).appendingPathComponent(name, isDirectory: false)
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        try Data(text.utf8).write(to: file, options: .withoutOverwriting)
        resolve(file.path)
      } catch let error as CocoaError where error.code == .fileWriteFileExists {
        reject("file_exists", "\(name) already exists in this workspace. Choose a different name.", error)
      } catch {
        reject("file_create", "Could not create \(name). \(error.localizedDescription)", error)
      }
    }
  }

  @objc(createWorkspaceFolder:name:resolver:rejecter:)
  func createWorkspaceFolder(_ workspace: String, name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard workspace.hasPrefix("/"), !workspace.contains("\0"), name.utf8.count <= 240,
          name.range(of: #"\A[\p{L}\p{N}][\p{L}\p{N} _.-]*\z"#, options: .regularExpression) != nil else {
      reject("folder_create_input", "Use a folder name without path separators.", nil)
      return
    }
    let folder = URL(fileURLWithPath: workspace, isDirectory: true).appendingPathComponent(name, isDirectory: true)
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        resolve(folder.path)
      } catch let error as CocoaError where error.code == .fileWriteFileExists {
        reject("folder_exists", "\(name) already exists in this workspace. Choose a different name.", error)
      } catch {
        reject("folder_create", "Could not create \(name). \(error.localizedDescription)", error)
      }
    }
  }

  @objc(listWorkspaceFiles:relativePath:resolver:rejecter:)
  func listWorkspaceFiles(_ workspace: String, relativePath: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let directory = try Self.workspaceFileURL(workspace, relativePath: relativePath)
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: directory.path, isDirectory: &isDirectory), isDirectory.boolValue else {
          throw NSError(domain: "OmiWorkspace", code: 1, userInfo: [NSLocalizedDescriptionKey: "That workspace folder no longer exists."])
        }
        let urls = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey], options: .skipsHiddenFiles)
          .filter { url in
            let name = url.lastPathComponent
            guard ![".git", "node_modules", "Pods", "build", "dist", ".next", ".expo", ".venv", "venv"].contains(name) else { return false }
            let values = try? url.resourceValues(forKeys: [.isSymbolicLinkKey])
            return values?.isSymbolicLink != true
          }
          .sorted { left, right in
            let leftDirectory = (try? left.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true
            let rightDirectory = (try? right.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true
            if leftDirectory != rightDirectory { return leftDirectory }
            return left.lastPathComponent.localizedStandardCompare(right.lastPathComponent) == .orderedAscending
          }
        resolve(urls.prefix(300).map { url -> [String: Any] in
          let values = try? url.resourceValues(forKeys: [.isDirectoryKey, .fileSizeKey])
          let path = relativePath.isEmpty ? url.lastPathComponent : "\(relativePath)/\(url.lastPathComponent)"
          return ["name": url.lastPathComponent, "path": path, "isDirectory": values?.isDirectory ?? false, "size": values?.fileSize ?? 0]
        })
      } catch {
        reject("workspace_list", "Could not read this workspace folder. \(error.localizedDescription)", error)
      }
    }
  }

  @objc(checkSource:ext:resolver:rejecter:)
  func checkSource(_ source: String, ext: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos:.utility).async {
      guard source.utf8.count <= 100000, ["py","js","cjs","mjs"].contains(ext) else { resolve("");return }
      let py = ext == "py"
      let candidates = py ? ["/opt/homebrew/bin/python3","/usr/local/bin/python3"] : ["/opt/homebrew/bin/node","/usr/local/bin/node"]
      guard let path = candidates.first(where:{FileManager.default.isExecutableFile(atPath:$0)}) else { resolve("");return }
      let proc = Process()
      proc.executableURL = URL(fileURLWithPath:path)
      proc.currentDirectoryURL = FileManager.default.temporaryDirectory
      proc.environment = ["PATH":"/usr/bin:/bin","LANG":"en_US.UTF-8"]
      proc.arguments = py ? ["-I","-S","-c","import ast,sys; ast.parse(sys.stdin.read())"] : ["--check",ext == "cjs" ? "--input-type=commonjs" : "--input-type=module","-"]
      let input = Pipe(), output = Pipe()
      proc.standardInput = input
      proc.standardError = output
      proc.standardOutput = FileHandle.nullDevice
      do {
        try proc.run()
        DispatchQueue.global(qos:.utility).async {
          try? input.fileHandleForWriting.write(contentsOf: Data(source.utf8))
          try? input.fileHandleForWriting.close()
        }
        let message = String(decoding:output.fileHandleForReading.readDataToEndOfFile(),as:UTF8.self)
        proc.waitUntilExit()
        let lines = message.components(separatedBy:"\n")
        let problem = lines.last(where:{$0.contains("SyntaxError:") || $0.contains("IndentationError:") || $0.contains("TabError:")}) ?? ""
        let loc = lines.last(where:{$0.contains("File \"<unknown>\", line") || $0.contains("[stdin]:") || $0.contains("[stdin:")}) ?? ""
        resolve(problem.isEmpty ? "" : String((loc+" "+problem).prefix(180)))
      } catch { resolve("") }
    }
  }

  @objc(paintCode:ranges:)
  func paintCode(_ source: String, ranges: [[NSNumber]]) {
    DispatchQueue.main.async {
      func paint(_ view: NSView) -> Bool {
        if let editor = view as? NSTextView, !editor.isFieldEditor, !editor.isHiddenOrHasHiddenAncestor,
           editor.string.utf16.elementsEqual(source.utf16), let layout = editor.layoutManager {
          let count = source.utf16.count
          layout.removeTemporaryAttribute(.foregroundColor, forCharacterRange: NSRange(location:0,length:count))
          for token in ranges where token.count == 3 {
            let start = token[0].intValue, end = token[1].intValue, rgb = token[2].intValue
            guard start >= 0, end > start, end <= count else { continue }
            let color = NSColor(srgbRed: CGFloat((rgb >> 16) & 255)/255, green: CGFloat((rgb >> 8) & 255)/255, blue: CGFloat(rgb & 255)/255, alpha:1)
            layout.addTemporaryAttribute(.foregroundColor, value:color, forCharacterRange:NSRange(location:start,length:end-start))
          }
          if let scroll = editor.enclosingScrollView, !(scroll.verticalRulerView is OmiLineNumbers) {
            editor.textContainer?.lineFragmentPadding = 38
            let ruler = OmiLineNumbers(scrollView:scroll,orientation:.verticalRuler)
            ruler.clientView = editor
            ruler.ruleThickness = 42
            scroll.verticalRulerView = ruler
            scroll.hasVerticalRuler = true
            scroll.rulersVisible = true
          }
          editor.enclosingScrollView?.verticalRulerView?.needsDisplay = true
          editor.needsDisplay = true
          return true
        }
        for child in view.subviews { if paint(child) { return true } }
        return false
      }
      for window in NSApp.windows where window.title == "Omi" {
        if let view = window.contentView { _ = paint(view) }
      }
    }
  }

  @objc(localCodeAvailable:rejecter:)
  func localCodeAvailable(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    if #available(macOS 26, *) { resolve(SystemLanguageModel.default.isAvailable) } else { resolve(false) }
  }

  @objc(localCode:resolver:rejecter:)
  func localCode(_ prompt: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    if #available(macOS 26, *), SystemLanguageModel.default.isAvailable {
      Task {
        do {
          let session = LanguageModelSession(instructions: "You are Omi Code, a programming assistant. Return concise working code in fenced blocks. Explain changes briefly. You cannot access files or run commands.")
          let response = try await session.respond(to: prompt)
          resolve(response.content)
        } catch { reject("local_code", "Try a shorter prompt or smaller selection. " + error.localizedDescription, error) }
      }
    } else { reject("local_code", "Apple Intelligence is unavailable on this Mac.", nil) }
  }

  @objc(readCodePage:path:page:resolver:rejecter:)
  func readCodePage(_ workspace: String, path: String, page: Int, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let file = try Self.workspaceFileURL(workspace, relativePath: path)
        let info = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        let length = info.fileSize ?? 0, chunk = 65536
        guard info.isRegularFile == true, page >= 0, page <= max(0,length-1)/chunk else { throw CocoaError(.fileReadUnknown) }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        try handle.seek(toOffset: UInt64(page*chunk))
        var data = try handle.read(upToCount: chunk+3) ?? Data()
        while let first = data.first, first & 192 == 128 { data.removeFirst() }
        let boundary = min(data.endIndex,chunk)
        var end = boundary
        while end < data.endIndex && data[end] & 192 == 128 { end += 1 }
        guard let text = String(data:data.prefix(max(0,end-data.startIndex)), encoding:.utf8), !text.contains("\0") else { throw CocoaError(.fileReadInapplicableStringEncoding) }
        resolve(["text":text,"pages":max(1,(length+chunk-1)/chunk)])
      } catch { reject("code_page",error.localizedDescription,error) }
    }
  }

  @objc(setCodeDirty:)
  func setCodeDirty(_ dirty: Bool) {
    DispatchQueue.main.async { OmiCodeWindow.inlineDirty = dirty }
  }

  @objc(saveCodeFile:path:original:text:resolver:rejecter:)
  func saveCodeFile(_ workspace: String, path: String, original: String?, text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do {
        let root = try Self.workspaceFileURL(workspace, relativePath: "")
        let file = try Self.workspaceFileURL(workspace, relativePath: path)
        try OmiCodeWindow.writeInline(root: root, file: file, path: path, original: original, text: text)
        resolve(true)
      } catch { reject("code_save", error.localizedDescription, error) }
    }
  }

  @objc(editWorkspaceFile:relativePath:resolver:rejecter:)
  func editWorkspaceFile(_ workspace: String, relativePath: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do {
        var path = relativePath
        if path.isEmpty {
          let alert = NSAlert()
          alert.messageText = "New file in workspace root"
          let field = NSTextField(frame: NSMakeRect(0,0,300,26))
          field.placeholderString = "example.swift"
          alert.accessoryView = field
          alert.window.initialFirstResponder = field
          alert.addButton(withTitle: "Create")
          alert.addButton(withTitle: "Cancel")
          guard alert.runModal() == .alertFirstButtonReturn else { resolve(false); return }
          path = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
          let root = try Self.workspaceFileURL(workspace, relativePath: "")
          try OmiCodeWindow.create(root, name: path)
        }
        let relativePath = path
        try OmiCodeWindow.open {
          let file = try Self.workspaceFileURL(workspace, relativePath: relativePath)
          let root = try Self.workspaceFileURL(workspace, relativePath: "")
          guard !relativePath.split(separator: "/").contains(where: { $0.hasPrefix(".") }),
                file.path == root.appendingPathComponent(relativePath).path else { throw CocoaError(.fileWriteNoPermission) }
          return file
        }
        resolve(relativePath)
      } catch { reject("editor_open", error.localizedDescription, error) }
    }
  }

  @objc(readWorkspaceFile:relativePath:resolver:rejecter:)
  func readWorkspaceFile(_ workspace: String, relativePath: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let file = try Self.workspaceFileURL(workspace, relativePath: relativePath)
        let values = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true else { throw NSError(domain: "OmiWorkspace", code: 2, userInfo: [NSLocalizedDescriptionKey: "Choose a file to preview."]) }
        guard (values.fileSize ?? 0) <= 8_388_608 else { throw NSError(domain: "OmiWorkspace", code: 3, userInfo: [NSLocalizedDescriptionKey: "This file exceeds the 8 MiB editing limit. Use the paged viewer."]) }
        let content = try String(contentsOf: file, encoding: .utf8)
        resolve(content)
      } catch {
        reject("workspace_read", "Could not preview this file. \(error.localizedDescription)", error)
      }
    }
  }

  @objc(runWorkspaceCommand:command:resolver:rejecter:)
  func runWorkspaceCommand(_ workspace: String, command: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    streamCommand(workspace, command: command, job: UUID().uuidString, resolver: resolve, rejecter: reject)
  }

  private let shellQueue = DispatchQueue(label:"omi.terminal.sessions")
  private var liveShells: [String:OmiInteractiveShell] = [:]

  @objc(openShell:resolver:rejecter:)
  func openShell(_ workspace:String, resolver resolve:@escaping RCTPromiseResolveBlock, rejecter reject:@escaping RCTPromiseRejectBlock) {
    shellQueue.async {
      do {
        let root = try Self.workspaceFileURL(workspace, relativePath:"")
        let job = UUID().uuidString
        let session = try OmiInteractiveShell(root)
        self.liveShells[job] = session
        resolve(job)
      } catch { reject("shell_start", error.localizedDescription,error) }
    }
  }

  @objc(shellIO:input:resolver:rejecter:)
  func shellIO(_ job:String,input:String,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock) {
    shellQueue.async {
      guard let session = self.liveShells[job] else {reject("shell_missing","Shell closed.",nil);return}
      do {
        if !input.isEmpty && session.process.isRunning {
          try session.write(input)
        }
        let done = !session.process.isRunning
        resolve(["done":done,"text":session.drain()])
        if done { self.liveShells.removeValue(forKey:job) }
      } catch {reject("shell_input",error.localizedDescription,error)}
    }
  }

  @objc(closeShell:)
  func closeShell(_ job:String) {
    shellQueue.async { self.liveShells.removeValue(forKey:job)?.stop() }
  }

  @objc(systemTerminal:resolver:rejecter:)
  func systemTerminal(_ workspace:String,resolver resolve:@escaping RCTPromiseResolveBlock,rejecter reject:@escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      do {
        let root = try Self.workspaceFileURL(workspace,relativePath:"")
        NSWorkspace.shared.open([root],withApplicationAt:URL(fileURLWithPath:"/System/Applications/Utilities/Terminal.app"),configuration:NSWorkspace.OpenConfiguration()) { _, error in
          if let error {reject("terminal_open",error.localizedDescription,error)} else {resolve(true)}
        }
      } catch {reject("terminal_path",error.localizedDescription,error)}
    }
  }

  private let commandJobs = NSMapTable<NSString, OmiWorkspaceCommandOutputBox>.strongToWeakObjects()
  private let jobLock = NSLock()

  @objc(commandTail:resolver:rejecter:)
  func commandTail(_ job: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    jobLock.lock()
    let box = commandJobs.object(forKey: job as NSString)
    jobLock.unlock()
    resolve(box?.text ?? "")
  }

  @objc(streamCommand:command:job:resolver:rejecter:)
  func streamCommand(_ workspace: String, command: String, job: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard !command.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, command.utf8.count <= 5_000 else {
      reject("workspace_command", "Enter a terminal command up to 5 KB.", nil)
      return
    }
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let root = try Self.workspaceFileURL(workspace, relativePath: "")
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: root.path, isDirectory: &isDirectory), isDirectory.boolValue else {
          throw NSError(domain: "OmiWorkspace", code: 4, userInfo: [NSLocalizedDescriptionKey: "Choose an existing workspace folder."])
        }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-lc", command]
        process.currentDirectoryURL = root
        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        process.environment = environment
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        process.standardInput = FileHandle.nullDevice
        let outputBox = OmiWorkspaceCommandOutputBox()
        self.jobLock.lock()
        self.commandJobs.setObject(outputBox, forKey: job as NSString)
        self.jobLock.unlock()
        defer {
          self.jobLock.lock()
          self.commandJobs.removeObject(forKey: job as NSString)
          self.jobLock.unlock()
        }
        let outputRead = DispatchSemaphore(value: 0)
        DispatchQueue.global(qos: .utility).async {
          while true {
            let block = pipe.fileHandleForReading.availableData
            if block.isEmpty { break }
            outputBox.append(block)
          }
          outputRead.signal()
        }
        let finished = DispatchSemaphore(value: 0)
        process.terminationHandler = { _ in finished.signal() }
        try process.run()
        let timedOut = finished.wait(timeout: .now() + 180) == .timedOut
        if timedOut {
          process.terminate()
          _ = finished.wait(timeout: .now() + 3)
        }
        _ = outputRead.wait(timeout: .now() + 5)
        resolve(["exitCode": timedOut ? -1 : process.terminationStatus, "timedOut": timedOut, "output": outputBox.text])
      } catch {
        reject("workspace_command", "Could not run the terminal command. \(error.localizedDescription)", error)
      }
    }
  }

  private static func workspaceFileURL(_ workspace: String, relativePath: String) throws -> URL {
    guard workspace.hasPrefix("/"), !workspace.contains("\0"), !relativePath.hasPrefix("/"), !relativePath.contains("\0") else {
      throw NSError(domain: "OmiWorkspace", code: 5, userInfo: [NSLocalizedDescriptionKey: "Invalid workspace path."])
    }
    let root = URL(fileURLWithPath: workspace, isDirectory: true).resolvingSymlinksInPath().standardizedFileURL
    let components = relativePath.split(separator: "/").map(String.init)
    guard !components.contains(where: { $0 == ".." || $0 == ".git" || $0 == ".env" || $0.hasPrefix(".env.") || $0 == ".aws" || $0 == ".ssh" || $0 == ".gnupg" || $0 == ".codex" }) else {
      throw NSError(domain: "OmiWorkspace", code: 6, userInfo: [NSLocalizedDescriptionKey: "That file is protected or outside the workspace."])
    }
    let candidate = components.reduce(root) { $0.appendingPathComponent($1) }.resolvingSymlinksInPath().standardizedFileURL
    guard candidate.path == root.path || candidate.path.hasPrefix(root.path.hasSuffix("/") ? root.path : root.path + "/") else {
      throw NSError(domain: "OmiWorkspace", code: 6, userInfo: [NSLocalizedDescriptionKey: "That file is outside the selected workspace."])
    }
    return candidate
  }

  @objc(readAttachments:resolver:rejecter:)
  func readAttachments(_ items: [String], resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let urls = items.prefix(6).map { URL(fileURLWithPath: $0) }
    DispatchQueue.global(qos: .userInitiated).async {
      do { resolve(try urls.map(OmiAttachment.read)) }
      catch { reject("attachment_read", error.localizedDescription, error) }
    }
  }

  @objc(exportHistory:resolver:rejecter:)
  func exportHistory(_ json: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let panel = NSSavePanel()
      panel.title = "Export Omi history"
      panel.nameFieldStringValue = "omi-history.json"
      panel.allowedContentTypes = [.json]
      panel.begin { response in
        guard response == .OK, let url = panel.url else { resolve(false); return }
        do { try Data(json.utf8).write(to: url, options: .atomic); resolve(true) }
        catch { reject("history_export", "Could not write the Omi history file.", error) }
      }
    }
  }

  @objc(importHistory:rejecter:)
  func importHistory(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let panel = NSOpenPanel()
      panel.title = "Import Omi history"
      panel.allowedContentTypes = [.json]
      panel.canChooseFiles = true
      panel.canChooseDirectories = false
      panel.allowsMultipleSelection = false
      panel.begin { response in
        guard response == .OK, let url = panel.url else { resolve(nil); return }
        do { resolve(try String(contentsOf: url, encoding: .utf8)) }
        catch { reject("history_import", "Could not read the selected Omi history file.", error) }
      }
    }
  }

  private static func readProgress(_ pipe: Pipe, id: String, openCode: Bool) -> Data {
    let handle = pipe.fileHandleForReading
    var data = Data()
    var offset = 0
    while true {
      let chunk = handle.availableData
      if chunk.isEmpty { break }
      data.append(chunk)
      guard !id.isEmpty else { continue }
      for end in (data.count - chunk.count)..<data.count where data[end] == 10 {
        let line = data[offset..<end]
        offset = end + 1
        var label: String?
        var details = [String: String]()
        if openCode {
          guard let event = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any] else { continue }
          if event["type"] as? String == "step_start" { label = "Omi is working…" }
          if let part = event["part"] as? [String: Any], let tool = part["tool"] as? String {
            let state = part["state"] as? [String: Any]
            let input = state?["input"] as? [String: Any]
            details["stepID"] = (part["callID"] ?? part["id"]) as? String
            let path = (input?["filePath"] ?? input?["path"]) as? String
            let file = path.map { " " + ($0 as NSString).lastPathComponent } ?? ""
            let query = (input?["pattern"] ?? input?["query"]) as? String ?? ""
            let status = state?["status"] as? String ?? "reported"
            if let command = input?["command"] as? String {
              details["command"] = String(command.prefix(800))
              let metadata = state?["metadata"] as? [String: Any]
              if let exit = metadata?["exit"] as? Int { details["exit"] = String(exit) }
            }
            if let output = (state?["error"] ?? state?["output"]) as? String {
              details["output"] = String(output.prefix(4000))
            }
            switch tool.lowercased() {
            case "read": label = "Read" + file
            case "grep", "glob", "search": label = "Searched for " + query + (file.isEmpty ? "" : " in" + file)
            case "list": label = "Listed files" + (file.isEmpty ? "" : " in" + file)
            case "write": label = "Write" + file
            case "edit": label = "Edit" + file
            default: label = tool.capitalized + file + " · " + status
            }
            if status == "error", let name = label, !name.hasSuffix("error") { label = name + " · error" }
          }
        } else if line.starts(with: "OmiStep ".utf8) {
          let payload = Data(line.dropFirst(8))
          if let fields = try? JSONDecoder().decode([String: String].self, from: payload) {
            label = fields["label"]
            details["command"] = fields["command"]
            details["output"] = fields["output"]
            details["exit"] = fields["exit"]
            details["stepID"] = fields["stepID"]
          } else {
            label = try? JSONDecoder().decode(String.self, from: payload)
          }
        }
        if let label {
          let fields = details.merging(["id": id, "text": String(label.prefix(140))]) { _, new in new }
          DispatchQueue.main.async {
            OmiMiniStore.shared.send("progress", fields: fields)
          }
        }
      }
    }
    return data
  }

  /// Omi's bundled terminal agent (agent/myagent.py), OpenCode-style.
  /// Free with local Ollama/llama.cpp; with a cloud provider the caller's
  /// Keychain key is passed in the process environment only (never in argv,
  /// never written to myagent's config). `--yes` is set because the app has
  /// already shown its approval dialog for this workspace task.
  @objc(runMyAgent:directory:provider:model:baseUrl:apiKey:mode:progressID:resolver:rejecter:)
  func runMyAgent(_ prompt: String, directory: String, provider: String, model: String, baseUrl: String, apiKey: String, mode: String, progressID: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let script = Self.findMyAgentScript() else {
        reject("myagent_missing", "Omi's terminal agent (agent/myagent.py) was not found. In a Terminal run `./agent/myagent doctor` from the Omi project, or rebuild Omi, then try Code mode again.", nil)
        return
      }
      let python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"].first(where: { FileManager.default.isExecutableFile(atPath: $0) }) ?? "/usr/bin/env"
      var arguments = python == "/usr/bin/env" ? ["python3", "-B", "-u", script] : ["-B", "-u", script]
      arguments += ["--provider", provider]
      if !model.isEmpty { arguments += ["--model", model] }
      if !baseUrl.isEmpty { arguments += ["--base-url", baseUrl] }
      arguments += ["--workspace", directory, "--mode", (mode == "plan" ? "plan" : "auto"), "--yes", "chat"]
      arguments += [prompt]
      let process = Process()
      process.executableURL = URL(fileURLWithPath: python)
      process.arguments = arguments
      var env = ProcessInfo.processInfo.environment
      env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
      env["OMI_AGENT_YES"] = "1"
      env["OMI_DESKTOP_PROGRESS"] = "1"
      if progressID.hasPrefix("fast-") { env["OMI_FAST_MODE"] = "1" }
      // Name matches agent/myagent.py PROVIDERS; custom endpoints read OMI_API_KEY.
      let keyEnv: [String: String] = [
        "openai": "OPENAI_API_KEY", "anthropic": "ANTHROPIC_API_KEY", "gemini": "GEMINI_API_KEY",
        "grok": "XAI_API_KEY", "groq": "GROQ_API_KEY", "openrouter": "OPENROUTER_API_KEY",
        "nvidia": "NVIDIA_API_KEY", "opencode-console": "OPENCODE_API_KEY",
        "deepseek": "DEEPSEEK_API_KEY", "mistral": "MISTRAL_API_KEY", "together": "TOGETHER_API_KEY",
        "fireworks": "FIREWORKS_API_KEY", "custom": "OMI_API_KEY",
      ]
      if !apiKey.isEmpty, let name = keyEnv[provider] { env[name] = apiKey }
      process.environment = env
      process.currentDirectoryURL = URL(fileURLWithPath: directory, isDirectory: true)
      let outPipe = Pipe()
      let errPipe = Pipe()
      process.standardOutput = outPipe
      process.standardError = errPipe
      // EOF instead of a hang if the agent ever tries to prompt.
      process.standardInput = FileHandle.nullDevice
      do {
        if progressID.hasPrefix("ide-") { try process.run() } else { try Self.launchCodingProcess(process) }
        defer { Self.clearCodingProcess(process) }
        // Drain stderr concurrently so a chatty agent cannot deadlock on a
        // full pipe buffer while stdout is being read.
        let errDone = DispatchSemaphore(value: 0)
        let errBox = OmiMyAgentErrorBox()
        DispatchQueue.global(qos: .utility).async {
          errBox.data = Self.readProgress(errPipe, id: progressID, openCode: false)
          errDone.signal()
        }
        let rawOut = outPipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let hasError = errDone.wait(timeout: .now() + 5) == .success
        let text = String(data: rawOut, encoding: .utf8) ?? ""
        let detail = hasError ? (String(data: errBox.data, encoding: .utf8) ?? "") : ""
        guard process.terminationStatus == 0 else {
          let agentError = detail.components(separatedBy: "\n").last { $0.hasPrefix("Omi: ") }
          let message = agentError.map { String($0.dropFirst("Omi: ".count)) }
            ?? detail.components(separatedBy: "\n").filter { !$0.hasPrefix("OmiStep ") }.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
          reject("myagent_failed", message.isEmpty ? "Omi's terminal agent exited with status \(process.terminationStatus). Run `./agent/myagent doctor` in Terminal to check your model server." : message, nil)
          return
        }
        let answer = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if answer.isEmpty { reject("myagent_empty", "Omi's terminal agent returned no answer. Run `./agent/myagent doctor` in Terminal to check your model server.", nil) }
        else { resolve(answer) }
      } catch {
        reject("myagent_launch", error.localizedDescription, error)
      }
    }
  }

  private static func findMyAgentScript() -> String? {
    if let override = ProcessInfo.processInfo.environment["OMI_MYAGENT_PATH"],
       !override.isEmpty, FileManager.default.isReadableFile(atPath: override) {
      return override
    }
    return Bundle.main.url(forResource: "myagent", withExtension: "py")?.path
  }

  @objc(runOpenCode:directory:model:agent:progressID:resolver:rejecter:)
  func runOpenCode(_ prompt: String, directory: String, model: String, agent: String, progressID: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    runOpenCodeWithFiles(prompt, directory: directory, model: model, agent: agent, files: [], progressID: progressID, resolver: resolve, rejecter: reject)
  }

  @objc(runOpenCodeWithFiles:directory:model:agent:files:progressID:resolver:rejecter:)
  func runOpenCodeWithFiles(_ prompt: String, directory: String, model: String, agent: String, files: [String], progressID: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      let candidates = ["/opt/homebrew/bin/opencode", "/usr/local/bin/opencode", "\(NSHomeDirectory())/.opencode/bin/opencode"]
      guard let binary = candidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
        reject("opencode_missing", "OpenCode CLI was not found. Install it, then try again.", nil)
        return
      }
      let process = Process()
      process.executableURL = URL(fileURLWithPath: binary)
      var arguments = ["run", "--format", "json"]
      if !model.isEmpty && model != "auto" { arguments += ["--model", model] }
      if !agent.isEmpty { arguments += ["--agent", agent] }
      for path in files.prefix(6) { arguments += ["--file", path] }
      arguments += ["--", prompt]
      process.arguments = arguments
      var env = ProcessInfo.processInfo.environment
      env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
      process.environment = env
      if directory.isEmpty {
        process.currentDirectoryURL = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
      } else {
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: directory, isDirectory: &isDirectory), isDirectory.boolValue else {
          reject("opencode_workspace", "The selected workspace folder is unavailable. Choose an existing folder and retry the task.", nil)
          return
        }
        process.currentDirectoryURL = URL(fileURLWithPath: directory, isDirectory: true)
      }
      let output = Pipe()
      process.standardOutput = output
      process.standardError = output
      do {
        if progressID.hasPrefix("ide-") { try process.run() } else { try Self.launchCodingProcess(process) }
        defer { Self.clearCodingProcess(process) }
        let raw = Self.readProgress(output, id: progressID, openCode: true)
        process.waitUntilExit()
        let text = String(data: raw, encoding: .utf8) ?? ""
        var answer = ""
        var failure: String?
        for line in text.split(separator: "\n") {
          guard let event = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
          if event["type"] as? String == "error" || event["error"] != nil {
            let error = event["error"] as? [String: Any]
            let data = error?["data"] as? [String: Any]
            failure = (data?["message"] as? String) ?? (error?["message"] as? String) ?? (event["message"] as? String) ?? "OpenCode reported an execution error."
          }
          let part = event["part"] as? [String: Any]
          if event["type"] as? String == "text", let value = (part?["text"] as? String) ?? (event["text"] as? String) { answer += value }
        }
        if let failure {
          reject("opencode_failed", failure, nil)
          return
        }
        guard process.terminationStatus == 0 else {
          reject("opencode_failed", "OpenCode exited with status \(process.terminationStatus). Check the provider connection and workspace, then retry.", nil)
          return
        }
        answer = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        if answer.isEmpty { reject("opencode_empty", "OpenCode returned no answer.", nil) }
        else { resolve(answer) }
      } catch {
        reject("opencode_launch", error.localizedDescription, error)
      }
    }
  }

  @objc(startAndroidQRPairing:rejecter:)
  func startAndroidQRPairing(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let suffix = String((0..<10).map { _ in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".randomElement()! })
    let password = String((0..<10).map { _ in String(Int.random(in: 0...9)) }.joined())
    let service = "studio-\(suffix)"
    let payload = "WIFI:T:ADB;S:\(service);P:\(password);;"
    guard let qr = Self.pairingQR(payload) else {
      reject("mirror_qr", "Could not create the Android pairing QR. Try again.", nil)
      return
    }
    Self.androidQRPairing = (service, password, Date())
    resolve(["qr": qr, "expiresIn": 90])
  }

  @objc(pairAndroidQRAndMirror:rejecter:)
  func pairAndroidQRAndMirror(resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let pairing = Self.androidQRPairing, Date().timeIntervalSince(pairing.createdAt) < 90 else {
      reject("mirror_qr_expired", "The QR expired. Show a fresh QR and scan it again.", nil)
      return
    }
    Self.androidQRPairing = nil
    Self.mirrorQueue.async {
      let locations = ["/opt/homebrew/bin", "/usr/local/bin"]
      func executable(_ name: String) -> String? {
        locations.map { $0 + "/" + name }.first(where: { FileManager.default.isExecutableFile(atPath: $0) })
      }
      guard let adb = executable("adb"), let scrcpy = executable("scrcpy") else {
        reject("mirror_tools", "Install Android Platform Tools and scrcpy first: brew install --cask android-platform-tools && brew install scrcpy.", nil)
        return
      }
      func run(_ arguments: [String], timeout: TimeInterval = 8) -> (Int32, String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: adb)
        process.arguments = arguments
        process.environment = ProcessInfo.processInfo.environment.merging(["PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"]) { _, value in value }
        let output = Pipe()
        process.standardOutput = output
        process.standardError = output
        do {
          try process.run()
          let timer = DispatchWorkItem { if process.isRunning { process.terminate() } }
          DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + timeout, execute: timer)
          let data = output.fileHandleForReading.readDataToEndOfFile()
          process.waitUntilExit()
          timer.cancel()
          return (process.terminationStatus, String(decoding: data, as: UTF8.self))
        } catch { return (-1, error.localizedDescription) }
      }
      func address(in output: String, serviceType: String, serviceName: String? = nil, host: String? = nil) -> String? {
        for line in output.split(whereSeparator: \.isNewline).map(String.init) {
          guard line.contains(serviceType), serviceName.map(line.contains) ?? true else { continue }
          let endpoint = line.split(whereSeparator: \.isWhitespace).last.map(String.init) ?? ""
          let pieces = endpoint.split(separator: ":", omittingEmptySubsequences: false)
          guard pieces.count == 2, let port = UInt16(pieces[1]), port > 0,
                pieces[0].split(separator: ".").count == 4,
                host.map({ endpoint.hasPrefix($0 + ":") }) ?? true else { continue }
          return endpoint
        }
        return nil
      }

      var pairingAddress: String?
      for _ in 0..<30 {
        let (_, services) = run(["mdns", "services"])
        pairingAddress = address(in: services, serviceType: "_adb-tls-pairing._tcp", serviceName: pairing.service)
        if pairingAddress != nil { break }
        Thread.sleep(forTimeInterval: 1)
      }
      guard let pairingAddress else {
        reject("mirror_qr_scan", "No phone was detected. Keep Wireless debugging on, connect the phone and Mac to the same Wi‑Fi, then scan the QR again.", nil)
        return
      }
      let (pairStatus, pairOutput) = run(["pair", pairingAddress, pairing.password], timeout: 15)
      guard pairStatus == 0, pairOutput.lowercased().contains("successfully paired") else {
        reject("mirror_qr_pair", "Android QR pairing failed: \(String(pairOutput.trimmingCharacters(in: .whitespacesAndNewlines).prefix(280))). Show a fresh QR and scan it again.", nil)
        return
      }

      let phoneHost = String(pairingAddress.split(separator: ":").first ?? "")
      var connectAddress: String?
      for _ in 0..<15 {
        let (_, services) = run(["mdns", "services"])
        connectAddress = address(in: services, serviceType: "_adb-tls-connect._tcp", host: phoneHost)
        if connectAddress != nil { break }
        Thread.sleep(forTimeInterval: 1)
      }
      guard let connectAddress else {
        reject("mirror_qr_connected", "Phone paired successfully, but its screen connection was not found yet. Keep both devices on the same Wi‑Fi, then use the main Wireless debugging IP:port and tap Open Android screen.", nil)
        return
      }
      let (connectStatus, connectOutput) = run(["connect", connectAddress])
      guard connectStatus == 0, connectOutput.lowercased().contains("connected to") else {
        reject("mirror_qr_connect", "Phone paired, but its screen connection failed: \(String(connectOutput.trimmingCharacters(in: .whitespacesAndNewlines).prefix(240))).", nil)
        return
      }
      let mirror = Process()
      mirror.executableURL = URL(fileURLWithPath: scrcpy)
      mirror.arguments = ["--serial", connectAddress, "--window-title", "Omi · Android", "--max-size", "1280", "--no-audio"]
      mirror.environment = ProcessInfo.processInfo.environment.merging(["ADB": adb]) { _, value in value }
      do {
        try mirror.run()
        resolve("Android paired over QR and its screen is open.")
      } catch {
        reject("mirror_qr_launch", "Android paired, but Omi could not open its screen: \(error.localizedDescription)", error)
      }
    }
  }
}

private struct BrowserTabCommand {
  enum Browser: String {
    case chrome = "com.google.Chrome", safari = "com.apple.Safari"
  }

  enum Action: String {
    case new, next, previous, count
  }

  let browser: Browser
  let action: Action
  let copies: Int

  var script: String {
    let selectTab = browser == .chrome
      ? "set active tab index of front window to destinationIndex"
      : "set current tab of front window to tab destinationIndex of front window"
    let operation: String
    switch action {
    case .count:
      operation = """
        if (count of windows) = 0 then return 0
        return count of tabs of front window
        """
    case .new:
      let newWindow = browser == .chrome ? "make new window" : "make new document"
      operation = """
        set requestedTabs to \(copies)
        set originalCount to 0
        if (count of windows) = 0 then
          \(newWindow)
          set requestedTabs to requestedTabs - 1
        else
          set originalCount to count of tabs of front window
        end if
        repeat requestedTabs times
          make new tab at end of tabs of front window
        end repeat
        set tabCount to count of tabs of front window
        if tabCount < (originalCount + \(copies)) then error "Incomplete tab creation"
        set destinationIndex to tabCount
        \(selectTab)
        activate
        return tabCount
        """
    case .next, .previous:
      let selectedIndex = browser == .chrome ? "active tab index of front window" : "index of current tab of front window"
      operation = """
        if (count of windows) = 0 then return 0
        set tabCount to count of tabs of front window
        if tabCount < 2 then return tabCount
        set destinationIndex to (\(selectedIndex)) \(action == .next ? "+ 1" : "- 1")
        if destinationIndex > tabCount then set destinationIndex to 1
        if destinationIndex < 1 then set destinationIndex to tabCount
        \(selectTab)
        activate
        return tabCount
        """
    }
    return """
      with timeout of 10 seconds
        tell application id "\(browser.rawValue)"
          \(operation)
        end tell
      end timeout
      """
  }
}

struct OmiAttachment: Identifiable, Equatable {
  let url: URL
  let kind: String
  var id: String { url.path }
  var name: String { url.lastPathComponent }

  var bridgeValue: [String: String] { ["path": id, "name": name, "kind": kind] }

  @MainActor static func pick(completion: @escaping ([Self]) -> Void) {
    let picker = NSOpenPanel()
    picker.title = "Attach files or folders"
    picker.canChooseFiles = true
    picker.canChooseDirectories = true
    picker.allowsMultipleSelection = true
    picker.level = .floating
    NSApp.activate(ignoringOtherApps: true)
    picker.begin { response in
      completion(response == .OK ? picker.urls.prefix(6).map(describe) : [])
    }
  }

  static func describe(_ url: URL) -> Self {
    let values = try? url.resourceValues(forKeys: [.isDirectoryKey, .contentTypeKey])
    let kind = values?.isDirectory == true ? "folder" : values?.contentType?.conforms(to: .image) == true ? "image" : "file"
    return Self(url: url, kind: kind)
  }

  static func thumbnail(_ url: URL, size: Int) -> CGImage? {
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: size] as CFDictionary
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options)
  }

  static func read(_ url: URL) throws -> [String: String] {
    let item = describe(url)
    var result = item.bridgeValue
    let accessed = url.startAccessingSecurityScopedResource()
    defer { if accessed { url.stopAccessingSecurityScopedResource() } }
    if item.kind == "folder" {
      let fm = FileManager.default
      let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .isDirectoryKey, .fileSizeKey]
      let entries = try fm.contentsOfDirectory(at: url, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles)
      let visible = entries.sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
      let names = visible.prefix(50).map { String($0.lastPathComponent.prefix(100)) }
      var summary = "Folder index (showing \(names.count) of \(entries.count)):\n" + names.joined(separator: "\n")
      let formats: Set<String> = ["md","txt","csv","ts","tsx","js","jsx","swift","py","html","css","rs","go","java","kt","cpp","c","h","rb"]
      var queue = Array(visible.prefix(80))
      var count = 0
      for depth in 0...1 {
        var next: [URL] = []
        for child in queue {
          if count >= 8 || summary.count >= 9500 { break }
          let name = child.lastPathComponent.lowercased()
          guard !["node_modules","vendor","build","dist","pods","secrets","__pycache__"].contains(name),
                !["password","credential","secret","private_key","token"].contains(where: { name.contains($0) }),
                let info = try? child.resourceValues(forKeys: keys), info.isSymbolicLink == false else { continue }
          if depth == 0 && info.isDirectory == true && next.count < 80 && child.pathExtension.isEmpty {
            if let files = try? fm.contentsOfDirectory(at: child, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles) {
              next += files.sorted { $0.path < $1.path }.prefix(min(12, 80 - next.count))
            }
          } else if info.isRegularFile == true && formats.contains(child.pathExtension.lowercased()),
                    (info.fileSize ?? Int.max) <= 512000,
                    let text = try? String(contentsOf: child, encoding: .utf8), !text.isEmpty, !text.contains("\0") {
            let relative = depth == 0 ? child.lastPathComponent : child.deletingLastPathComponent().lastPathComponent + "/" + child.lastPathComponent
            summary += "\n\nExcerpt from \(relative):\n" + text.prefix(1200)
            count += 1
          }
        }
        queue = next
      }
      result["text"] = String(summary.prefix(10000))
      return result
    }
    guard try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
      throw CocoaError(.fileReadUnsupportedScheme, userInfo: [NSLocalizedDescriptionKey: "\(item.name) is not a regular file."])
    }
    if item.kind == "image" {
      guard let image = thumbnail(url, size: 1280),
            let jpeg = NSBitmapImageRep(cgImage: image).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) else {
        throw CocoaError(.fileReadCorruptFile, userInfo: [NSLocalizedDescriptionKey: "Could not read \(item.name) as an image."])
      }
      result["image"] = "data:image/jpeg;base64," + jpeg.base64EncodedString()
      let request = VNRecognizeTextRequest()
      if #available(macOS 13.0, *) { request.automaticallyDetectsLanguage = true }
      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = true
      if (try? VNImageRequestHandler(url: url).perform([request])) != nil {
        let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
        let recognized = String(lines.joined(separator: "\n").prefix(10_000))
        if !recognized.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          result["text"] = "Text recognized in image (on this Mac):\n" + recognized
        }
      }
    } else if url.pathExtension.lowercased() == "pdf" {
      guard let pdf = PDFDocument(url: url), !pdf.isLocked else {
        throw CocoaError(.fileReadCorruptFile, userInfo: [NSLocalizedDescriptionKey: "Could not read \(item.name) as an unlocked PDF."])
      }
      var text = ""
      for index in 0..<min(16, pdf.pageCount) where text.count < 10_000 {
        text += (pdf.page(at: index)?.string ?? "") + "\n"
      }
      guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        throw CocoaError(.fileReadUnknownStringEncoding, userInfo: [NSLocalizedDescriptionKey: "\(item.name) has no selectable text. Scanned PDFs need OCR before attaching."])
      }
      result["text"] = String(text.prefix(10_000))
    } else {
      let handle = try FileHandle(forReadingFrom: url)
      defer { try? handle.close() }
      let data = try handle.read(upToCount: 40_004) ?? Data()
      let text = data.count == 40_004
        ? (0...3).lazy.compactMap { String(data: data.dropLast($0), encoding: .utf8) }.first
        : String(data: data, encoding: .utf8)
      guard let text, !text.contains("\0") else {
        throw CocoaError(.fileReadUnknownStringEncoding, userInfo: [NSLocalizedDescriptionKey: "Could not read \(item.name). Attach a text file, CSV, PDF, image, or folder."])
      }
      result["text"] = String(text.prefix(10_000))
    }
    return result
  }
}

private struct AccessibleApp {
  private enum SearchError: LocalizedError {
    case controlUnavailable

    var errorDescription: String? {
      "Omi couldn’t use WhatsApp search. Make sure WhatsApp is signed in and its Chats tab is open, then try again."
    }
  }

  private let pid: pid_t
  private let app: AXUIElement
  private let searchID = "TokenizedSearchBar_TextView"

  init(pid: pid_t) {
    self.pid = pid
    app = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(app, 0.25)
  }

  func snapshot(appName: String) throws -> [String: String] {
    guard let window = wait(for: 3, until: { activeWindow() }) else {
      throw NSError(domain: "OmiAppAction", code: 2, userInfo: [NSLocalizedDescriptionKey: "Bring a window in \(appName) to the front and try again."])
    }
    let title = string(window, kAXTitleAttribute) ?? appName
    let entries = Array(descendants(of: window)).prefix(180).compactMap { element -> String? in
      if string(element, kAXSubroleAttribute) == kAXSecureTextFieldSubrole { return nil }
      let role = string(element, kAXRoleAttribute) ?? "element"
      let parts = [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute, kAXHelpAttribute, kAXURLAttribute]
        .compactMap { attribute -> String? in
          guard let value = string(element, attribute) else { return nil }
          let clean = value.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
          guard !clean.isEmpty else { return nil }
          return String(clean.prefix(320))
        }
      guard !parts.isEmpty else { return nil }
      var seen = Set<String>()
      return "[\(role)] " + parts.filter { seen.insert($0).inserted }.joined(separator: " · ")
    }
    return ["app": appName, "window": String(title.prefix(200)), "content": entries.joined(separator: "\\n").prefix(24_000).description]
  }

  func perform(appName: String, control: String, text: String, submit: String) throws -> String {
    guard wait(for: 3, until: { activeWindow() }) != nil else { throw actionError("Bring a window in \(appName) to the front and try again.") }
    if !control.isEmpty { try clickControl(control) }
    if !text.isEmpty {
      guard let field = wait(for: 1, until: { editableFocus() }),
            let before = string(field, kAXValueAttribute) else {
        throw actionError("Select an editable text field in \(appName) first.")
      }
      let selection = string(field, kAXSelectedTextAttribute) ?? ""
      var settable: DarwinBoolean = false
      let attribute = kAXSelectedTextAttribute as CFString
      guard activeWindow() != nil,
            AXUIElementIsAttributeSettable(field, attribute, &settable) == .success, settable.boolValue,
            AXUIElementSetAttributeValue(field, attribute, text as CFString) == .success,
            wait(for: 1, until: {
              guard let after = string(field, kAXValueAttribute), after.contains(text),
                    before != after || selection == text else { return nil as Bool? }
              return true
            }) != nil else { throw actionError("Omi could not verify the text in \(appName). Check the field before retrying.") }
      if !submit.isEmpty {
        guard normalized(string(field, kAXValueAttribute) ?? "") == normalized(text) else {
          throw actionError("Omi typed the text, but the field contains other text. Review the field before sending.")
        }
        try clickControl(submit)
      }
    }
    if !submit.isEmpty { return "Entered the confirmed text and clicked “\(submit)” in \(appName)." }
    if !text.isEmpty { return "Entered the text in \(appName)." }
    return "Clicked “\(control)” in \(appName)."
  }

  private func actionError(_ message: String) -> NSError {
    NSError(domain: "OmiAppAction", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
  }

  private func activeWindow() -> AXUIElement? {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return nil }
    return focusedWindow()
  }

  private func editableFocus() -> AXUIElement? {
    guard activeWindow() != nil, let field = element(app, kAXFocusedUIElementAttribute),
          let role = string(field, kAXRoleAttribute), [kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole].contains(role),
          string(field, kAXSubroleAttribute) != kAXSecureTextFieldSubrole else { return nil }
    return field
  }

  private func clickControl(_ label: String) throws {
    guard let window = activeWindow() else { throw actionError("The app lost focus before Omi could click “\(label)”.") }
    let wanted = normalized(label)
    let matches = descendants(of: window).filter { control in
      guard let role = string(control, kAXRoleAttribute),
            [kAXButtonRole, kAXCheckBoxRole, kAXRadioButtonRole, "AXLink"].contains(role),
            value(control, kAXEnabledAttribute) as? Bool != false else { return false }
      return [kAXTitleAttribute, kAXDescriptionAttribute, kAXIdentifierAttribute].contains {
        normalized(string(control, $0) ?? "") == wanted
      }
    }
    guard matches.count == 1, let match = matches.first else {
      throw actionError(matches.isEmpty ? "Omi couldn’t find an enabled control named “\(label)” in the front window." : "More than one control is named “\(label)”. Use its unique label or identifier.")
    }
    var rawPosition: CFTypeRef?
    var rawSize: CFTypeRef?
    if AXUIElementCopyAttributeValue(match, kAXPositionAttribute as CFString, &rawPosition) == .success,
       AXUIElementCopyAttributeValue(match, kAXSizeAttribute as CFString, &rawSize) == .success,
       let rawPosition, let rawSize, CFGetTypeID(rawPosition) == AXValueGetTypeID(), CFGetTypeID(rawSize) == AXValueGetTypeID() {
      var position = CGPoint.zero
      var size = CGSize.zero
      if AXValueGetValue(rawPosition as! AXValue, .cgPoint, &position), AXValueGetValue(rawSize as! AXValue, .cgSize, &size), size.width > 0, size.height > 0 {
        let point = CGPoint(x: position.x + size.width / 2, y: position.y + size.height / 2)
        var hit: AXUIElement?
        if AXUIElementCopyElementAtPosition(app, Float(point.x), Float(point.y), &hit) == .success,
           let hit, CFEqual(hit, match) || element(hit, kAXParentAttribute).map({ CFEqual($0, match) }) == true,
           activeWindow().map({ CFEqual($0, window) }) == true {
          CGWarpMouseCursorPosition(point)
        }
      }
    }
    guard activeWindow().map({ CFEqual($0, window) }) == true,
          AXUIElementPerformAction(match, kAXPressAction as CFString) == .success else {
      throw actionError("Omi couldn’t activate “\(label)”. Check the app before retrying.")
    }
  }

  func sendWhatsAppMessage(to recipient: String, message: String) throws -> String {
    let status = try openWhatsAppChat(recipient, exactOnly: true)
    guard status == "opened" else { throw actionError("WhatsApp couldn’t verify a single chat for “\(recipient)”. Try its exact display name.") }
    guard let window = activeWindow() else { throw actionError("WhatsApp lost focus before the message was entered.") }
    let wanted = normalizedRecipient(recipient)
    let verifyHeader = {
      self.descendants(of: window).contains { element in
        let role = self.string(element, kAXRoleAttribute)
        let id = self.string(element, kAXIdentifierAttribute) ?? ""
        guard role == "AXHeading" || id.hasPrefix("ChatHeader_") || id.hasPrefix("ChatNavigationBar_") else { return false }
        return [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute].contains {
          self.normalizedRecipient(self.string(element, $0) ?? "") == wanted
        }
      }
    }
    let composerID = "ChatBar_ComposerTextView"
    guard let field = wait(for: 2, until: {
      verifyHeader() ? find(in: window, where: { string($0, kAXIdentifierAttribute) == composerID }) : nil
    }), let before = string(field, kAXValueAttribute), before.isEmpty || before == message else {
      throw actionError("Omi couldn’t verify the chat and an empty message field. Open WhatsApp to check the recipient and any existing draft.")
    }
    guard AXUIElementSetAttributeValue(field, kAXFocusedAttribute as CFString, kCFBooleanTrue) == .success,
          let focused = editableFocus(), CFEqual(focused, field) else {
      throw actionError("Omi couldn’t focus the verified WhatsApp composer.")
    }
    if before.isEmpty { try sendKey(0, text: message) }
    guard wait(for: 1, until: { string(field, kAXValueAttribute) == message ? true : nil }) != nil,
          activeWindow().map({ CFEqual($0, window) }) == true, verifyHeader() else {
      throw actionError("Omi couldn’t verify the text and recipient. Check the WhatsApp draft before retrying.")
    }
    try clickControl("ChatBar_SendButton")
    guard wait(for: 1.2, until: { string(field, kAXValueAttribute) == "" ? true : nil }) != nil else {
      throw actionError("Omi clicked Send but couldn’t verify that WhatsApp cleared the composer. Check the chat before retrying.")
    }
    return "Submitted the confirmed message in WhatsApp to “\(recipient)”."
  }

  func openWhatsAppChat(_ name: String, exactOnly: Bool = false) throws -> String {
    // Verify focus before sending keystrokes. WhatsApp's search control can
    // be exposed as read-only text while active, even though it accepts typing.
    guard wait(for: 4, until: { focusedWindow() }) != nil,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { throw SearchError.controlUnavailable }
    if focusedSearch() == nil { try sendKey(3, flags: .maskCommand) } // Command-F
    guard let search = wait(for: 1.5, until: { focusedSearch() }) else { throw SearchError.controlUnavailable }
    if AXUIElementSetAttributeValue(search, kAXValueAttribute as CFString, name as CFString) != .success {
      try sendKey(0, flags: .maskCommand, requiresSearch: true) // Command-A
      try sendKey(0, text: name, requiresSearch: true)
    }
    guard wait(for: 1, until: { focusedSearch().flatMap { string($0, kAXValueAttribute) == name ? true : nil } }) != nil else {
      throw SearchError.controlUnavailable
    }

    // Search results update asynchronously. Require the visible candidates to
    // settle before considering a unique match. Read chat labels, never previews.
    let wanted = normalizedRecipient(name)
    var previous: [String] = []
    var stableSince = ProcessInfo.processInfo.systemUptime
    let choice: (status: String, chat: AXUIElement?)? = wait(for: 3) {
      guard let search = focusedSearch(), string(search, kAXValueAttribute) == name,
            let window = focusedWindow() else { return ("searched", nil) }
      guard let results = find(in: window, where: { normalized(string($0, kAXDescriptionAttribute) ?? "") == "search results" }) else { return nil }
      let entries = descendants(of: results).compactMap { element -> (AXUIElement, String)? in
        guard string(element, kAXRoleAttribute) == kAXButtonRole,
              normalized(string(element, kAXHelpAttribute) ?? "").contains("open chat"),
              let description = string(element, kAXDescriptionAttribute) else { return nil }
        let label = description.replacingOccurrences(of: #",\s*\d+ unread messages?\s*$"#, with: "", options: .regularExpression)
        return (element, normalizedRecipient(label))
      }
      let labels = entries.map(\.1)
      let now = ProcessInfo.processInfo.systemUptime
      if labels != previous {
        previous = labels
        stableSince = now
      }
      guard now - stableSince >= 0.35 else { return nil }
      let exact = entries.filter { $0.1 == wanted }
      let matches = exact.isEmpty && !exactOnly ? entries.filter { $0.1.hasPrefix(wanted + " ") } : exact
      if matches.count > 1 { return ("ambiguous", nil) }
      guard let match = matches.first else { return nil }
      return ("matched", match.0)
    }
    if let choice {
      guard let chat = choice.chat else { return choice.status }
      guard let search = focusedSearch(), string(search, kAXValueAttribute) == name,
            NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
            AXUIElementPerformAction(chat, kAXPressAction as CFString) == .success else { return "searched" }
      return wait(for: 0.75, until: {
        let selected = value(chat, kAXSelectedAttribute) as? Bool ?? false
        return (selected || focusedSearch() == nil) ? "opened" : nil
      }) ?? "searched"
    }
    if let window = focusedWindow(), find(in: window, where: { string($0, kAXRoleAttribute) == kAXStaticTextRole && normalized(string($0, kAXDescriptionAttribute) ?? "") == "no results" }) != nil { return "missing" }
    return "searched"
  }

  /// Open the single exact match, verify its header, then press the
  /// unique voice/video call button. Anything else — ambiguous, missing,
  /// merely searched, unverified recipient, or no unique call button —
  /// returns a status without placing a call.
  func callWhatsAppChat(_ name: String, callKind: String) throws -> String {
    let status = try openWhatsAppChat(name, exactOnly: true)
    guard status == "opened" else { return status }
    guard let window = activeWindow() ?? focusedWindow() else { return "unverified" }
    let wanted = normalizedRecipient(name)
    let elements = Array(descendants(of: window))
    let verified = elements.contains { element in
      let role = string(element, kAXRoleAttribute)
      let id = string(element, kAXIdentifierAttribute) ?? ""
      guard role == "AXHeading" || id.hasPrefix("ChatHeader_") || id.hasPrefix("ChatNavigationBar_") else { return false }
      return [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute].contains {
        let candidate = normalizedRecipient(string(element, $0) ?? "")
        return candidate == wanted
      }
    }
    guard verified, NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return "unverified" }
    let isVideo = callKind == "video"
    let candidates = elements.filter { element in
      guard string(element, kAXRoleAttribute) == kAXButtonRole,
            value(element, kAXEnabledAttribute) as? Bool != false else { return false }
      let labels = [kAXTitleAttribute, kAXDescriptionAttribute, kAXIdentifierAttribute, kAXHelpAttribute]
        .map { normalized(string(element, $0) ?? "") }
      let joined = labels.joined(separator: " ")
      let compact = labels.map { $0.replacingOccurrences(of: " ", with: "") }.joined(separator: " ")
      if isVideo {
        return joined.contains("video call") || compact.contains("videocall")
      }
      return !joined.contains("video call") && !compact.contains("videocall")
        && (joined.contains("voice call") || joined.contains("audio call")
          || compact.contains("voicecall") || compact.contains("audiocall"))
    }
    guard candidates.count == 1, let button = candidates.first,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          AXUIElementPerformAction(button, kAXPressAction as CFString) == .success else { return "no-call-control" }
    _ = wait(for: 0.5, until: { NSWorkspace.shared.frontmostApplication?.processIdentifier == pid ? true : nil })
    return "called"
  }

  private func sendKey(_ code: CGKeyCode, flags: CGEventFlags = [], text: String? = nil, requiresSearch: Bool = false) throws {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          !requiresSearch || focusedSearch() != nil,
          let down = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false) else { throw SearchError.controlUnavailable }
    down.flags = flags
    up.flags = flags
    if let text {
      let characters = Array(text.utf16)
      characters.withUnsafeBufferPointer { buffer in
        down.keyboardSetUnicodeString(stringLength: buffer.count, unicodeString: buffer.baseAddress)
        up.keyboardSetUnicodeString(stringLength: buffer.count, unicodeString: buffer.baseAddress)
      }
    }
    down.postToPid(pid)
    up.postToPid(pid)
  }

  private func focusedWindow() -> AXUIElement? { element(app, kAXFocusedWindowAttribute) }

  private func focusedSearch() -> AXUIElement? {
    guard let focused = element(app, kAXFocusedUIElementAttribute), string(focused, kAXIdentifierAttribute) == searchID else { return nil }
    return focused
  }

  private func value(_ element: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var result: CFTypeRef?
    return AXUIElementCopyAttributeValue(element, attribute as CFString, &result) == .success ? result : nil
  }

  private func element(_ parent: AXUIElement, _ attribute: String) -> AXUIElement? {
    guard let result = value(parent, attribute), CFGetTypeID(result) == AXUIElementGetTypeID() else { return nil }
    return (result as! AXUIElement)
  }

  private func string(_ element: AXUIElement, _ attribute: String) -> String? { value(element, attribute) as? String }

  private func find(in root: AXUIElement, where matches: (AXUIElement) -> Bool) -> AXUIElement? {
    descendants(of: root).first(where: matches)
  }

  private func descendants(of root: AXUIElement) -> any Sequence<AXUIElement> {
    var queue = [root]
    var index = 0
    return AnySequence {
      AnyIterator {
        guard index < queue.count, index < 160 else { return nil }
        let element = queue[index]
        index += 1
        let children = value(element, kAXChildrenAttribute) as? [AXUIElement] ?? []
        queue.append(contentsOf: children.prefix(160 - queue.count))
        return element
      }
    }
  }

  private func wait<T>(for seconds: TimeInterval, until condition: () -> T?) -> T? {
    let deadline = ProcessInfo.processInfo.systemUptime + seconds
    repeat {
      if let value = condition() { return value }
      Thread.sleep(forTimeInterval: 0.08)
    } while ProcessInfo.processInfo.systemUptime < deadline
    return nil
  }

  private func normalized(_ text: String) -> String {
    let bidiMarks = CharacterSet(charactersIn: "\u{200E}\u{200F}\u{202A}\u{202B}\u{202C}\u{2066}\u{2067}\u{2068}\u{2069}")
    return text.components(separatedBy: bidiMarks).joined().trimmingCharacters(in: .whitespacesAndNewlines)
      .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
  }

  private func normalizedRecipient(_ text: String) -> String {
    let value = normalized(text)
    guard value.range(of: #"\A\+?[0-9][0-9 ()\-.]{6,24}\z"#, options: .regularExpression) != nil else { return value }
    return value.filter { $0.isASCII && $0.isNumber }
  }
}

/// Carries stderr bytes from the concurrent drain queue back to the caller.
/// Only read after the drain semaphore signals (or times out at process exit).
private final class OmiMyAgentErrorBox: @unchecked Sendable {
  var data = Data()
}

private final class OmiWorkspaceCommandOutputBox: @unchecked Sendable {
  private let lock = NSLock()
  private var data = Data()
  private var clipped = false
  func append(_ block: Data) {
    lock.lock()
    defer { lock.unlock() }
    data.append(block)
    if data.count > 40000 {
      data.removeFirst(data.count - 40000)
      clipped = true
    }
  }
  var text: String {
    lock.lock()
    defer { lock.unlock() }
    return (clipped ? "[Earlier output trimmed]\n" : "") + String(decoding: data, as: UTF8.self)
  }
}

// Independent windows keep unsaved code alive while Chat and Terminal switch panels.
final class OmiLineNumbers: NSRulerView {
  private weak var indexedStorage: NSTextStorage?
  private var lineStarts = [Int]()
  @objc private func invalidateLines(_ note: Notification) {
    if let storage = note.object as? NSTextStorage, storage.editedMask.contains(.editedCharacters) {
      lineStarts.removeAll(keepingCapacity:true)
      needsDisplay = true
    }
  }
  private func firstVisibleNumber(_ text:NSTextView, _ offset:Int) -> Int {
    guard let storage = text.textStorage else {return 1}
    if indexedStorage !== storage {
      NotificationCenter.default.removeObserver(self, name:NSTextStorage.didProcessEditingNotification, object:indexedStorage)
      indexedStorage = storage
      NotificationCenter.default.addObserver(self,selector:#selector(invalidateLines(_:)),name:NSTextStorage.didProcessEditingNotification,object:storage)
      lineStarts.removeAll()
    }
    if lineStarts.isEmpty {
      lineStarts.append(0)
      for (index,unit) in storage.string.utf16.enumerated() where unit == 10 { lineStarts.append(index+1) }
    }
    var low=0, high=lineStarts.count
    while low<high {
      let mid=(low+high)/2
      if lineStarts[mid]<offset {low=mid+1} else {high=mid}
    }
    return low+1
  }

  override func drawHashMarksAndLabels(in rect: NSRect) {
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSBezierPath(rect: bounds).addClip()
    guard let text = clientView as? NSTextView, let layout = text.layoutManager, let container = text.textContainer else { return }
    let glyphs = layout.glyphRange(forBoundingRect:text.visibleRect,in:container)
    let source = text.string as NSString
    var glyph = glyphs.location
    guard glyph < NSMaxRange(glyphs) else { return }
    let first = layout.characterIndexForGlyph(at:glyph)
    var number = firstVisibleNumber(text,first)
    while glyph < NSMaxRange(glyphs) {
      var range = NSRange()
      let line = layout.lineFragmentRect(forGlyphAt:glyph,effectiveRange:&range)
      let start = layout.characterIndexForGlyph(at:glyph)
      if start == 0 || source.character(at:start-1) == 10 {
        let pos = convert(NSPoint(x:0,y:line.minY+text.textContainerOrigin.y),from:text)
        let label = String(number) as NSString
        if pos.y + 16 > bounds.maxY { break }
        label.draw(at:NSPoint(x:ruleThickness-9-CGFloat(label.length)*7,y:pos.y+2),withAttributes:[.font:NSFont.monospacedDigitSystemFont(ofSize:11,weight:.regular),.foregroundColor:NSColor.secondaryLabelColor])
        number += 1
      }
      glyph = max(glyph+1,NSMaxRange(range))
    }
  }
}

final class OmiCodeWindow: NSWindowController, NSWindowDelegate, NSTextViewDelegate {
  private static var editors: [URL: OmiCodeWindow] = [:]
  private let editor = NSTextView()
  private let status = NSTextField(labelWithString: "")
  private var original = Data()
  private var target: URL!
  private var validate: (() throws -> URL)!

  static var inlineDirty = false
  static func writeInline(root: URL, file: URL, path: String, original: String?, text: String) throws {
    let parts = path.components(separatedBy: "/")
    guard !parts.contains(where: { $0.isEmpty || $0.hasPrefix(".") || $0.contains(":") || $0.rangeOfCharacter(from: .controlCharacters) != nil }),
          file.path == root.appendingPathComponent(path).path, text.utf8.count <= 8_388_608, !text.contains("\0") else { throw CocoaError(.fileWriteNoPermission) }
    if let original {
      let info = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
      guard info.isRegularFile == true, (info.fileSize ?? Int.max) <= 8_388_608, try Data(contentsOf: file) == Data(original.utf8) else {
        throw NSError(domain: "OmiCode", code: 2, userInfo:[NSLocalizedDescriptionKey:"File changed on disk. Copy your edits before reloading."])
      }
      try Data(text.utf8).write(to: file, options: .atomic)
    } else {
      try Data(text.utf8).write(to: file, options: .withoutOverwriting)
    }
  }

  static func confirmQuit() -> Bool {
    if inlineDirty {
      let alert = NSAlert()
      alert.messageText = "Quit and discard unsaved Omi Code edits?"
      alert.addButton(withTitle: "Cancel")
      alert.addButton(withTitle: "Discard and Quit")
      if alert.runModal() != .alertSecondButtonReturn { return false }
    }
    for controller in Array(editors.values) {
      if let win = controller.window, win.isDocumentEdited {
        controller.showWindow(nil)
        if !controller.windowShouldClose(win) { return false }
      }
    }
    return true
  }

  static func create(_ root: URL, name: String) throws {
    guard !name.isEmpty, name.utf8.count <= 240, !name.hasPrefix("."),
          !name.contains("/"), !name.contains(":"), name.rangeOfCharacter(from: .controlCharacters) == nil else {
      throw CocoaError(.fileWriteInvalidFileName)
    }
    try Data().write(to: root.appendingPathComponent(name), options: .withoutOverwriting)
  }

  static func open(_ locate: @escaping () throws -> URL) throws {
    let file = try locate()
    if let current = editors[file] { current.showWindow(nil); return }
    let values = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
    guard values.isRegularFile == true, (values.fileSize ?? Int.max) <= 512000 else { throw CocoaError(.fileReadTooLarge) }
    let bytes = try Data(contentsOf: file)
    guard let source = String(data: bytes, encoding: .utf8), !source.contains("\0") else { throw CocoaError(.fileReadInapplicableStringEncoding) }
    let win = NSWindow(contentRect: NSMakeRect(0,0,860,610), styleMask: [.titled,.closable,.resizable,.miniaturizable], backing: .buffered, defer: false)
    win.isReleasedWhenClosed = false
    let controller = OmiCodeWindow(window: win)
    controller.target = file
    controller.original = bytes
    controller.validate = locate
    editors[file] = controller
    controller.configure(win, source)
  }

  private func configure(_ win: NSWindow, _ source: String) {
    win.delegate = self
    win.title = "Omi Code — " + target.lastPathComponent
    win.minSize = NSSize(width: 480,height: 320)
    let save = NSButton(title: "Save", target: self, action: #selector(saveCode))
    save.keyEquivalent = "s"
    save.keyEquivalentModifierMask = .command
    let find = NSButton(title: "Find", target: self, action: #selector(findCode))
    find.keyEquivalent = "f"
    find.keyEquivalentModifierMask = .command
    let bar = NSStackView(views: [status,find,save])
    bar.spacing = 12
    let scroll = NSScrollView()
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    editor.isRichText = false
    editor.allowsUndo = true
    editor.usesFindBar = true
    editor.isAutomaticQuoteSubstitutionEnabled = false
    editor.isAutomaticDashSubstitutionEnabled = false
    editor.isAutomaticTextReplacementEnabled = false
    editor.isAutomaticSpellingCorrectionEnabled = false
    editor.isContinuousSpellCheckingEnabled = false
    editor.isAutomaticLinkDetectionEnabled = false
    editor.isVerticallyResizable = true
    editor.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude,height: CGFloat.greatestFiniteMagnitude)
    editor.autoresizingMask = [.width]
    editor.textContainer?.widthTracksTextView = true
    editor.textContainerInset = NSSize(width: 16,height: 16)
    editor.font = .monospacedSystemFont(ofSize: 14, weight: .regular)
    editor.string = source
    editor.delegate = self
    editor.setAccessibilityLabel("Code editor")
    scroll.documentView = editor
    let root = win.contentView!
    for v in [bar as NSView,scroll] { root.addSubview(v); v.translatesAutoresizingMaskIntoConstraints = false }
    NSLayoutConstraint.activate([
      bar.topAnchor.constraint(equalTo: root.topAnchor,constant: 10),
      bar.leadingAnchor.constraint(equalTo: root.leadingAnchor,constant: 16),
      bar.trailingAnchor.constraint(equalTo: root.trailingAnchor,constant: -16),
      scroll.topAnchor.constraint(equalTo: bar.bottomAnchor,constant: 10),
      scroll.leadingAnchor.constraint(equalTo: root.leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: root.trailingAnchor),
      scroll.bottomAnchor.constraint(equalTo: root.bottomAnchor)
    ])
    root.layoutSubtreeIfNeeded()
    editor.frame.size.width = scroll.contentSize.width
    editor.sizeToFit()
    updateStatus()
    win.center()
    showWindow(nil)
    win.makeFirstResponder(editor)
  }

  private func updateStatus() {
    let dirty = Data(editor.string.utf8) != original
    window?.isDocumentEdited = dirty
    status.stringValue = target.pathExtension.uppercased() + "   ·   UTF-8   ·   " + (dirty ? "Unsaved changes" : "Saved")
  }
  func textDidChange(_ notification: Notification) { updateStatus() }
  @objc private func findCode() {
    let item = NSMenuItem()
    item.tag = Int(NSTextFinder.Action.showFindInterface.rawValue)
    editor.performFindPanelAction(item)
  }
  @objc private func saveCode() {
    do { try writeChanges() } catch { NSAlert(error: error).runModal() }
  }
  private func writeChanges() throws {
      let data = Data(editor.string.utf8)
      guard data.count <= 512000 else { throw CocoaError(.fileReadTooLarge) }
      guard try validate() == target, try Data(contentsOf: target) == original else {
        throw NSError(domain: "OmiCode", code: 1, userInfo: [NSLocalizedDescriptionKey: "This file changed on disk. Copy your edits before reopening it."])
      }
      try data.write(to: target, options: .atomic)
      original = data
      updateStatus()
  }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    if !sender.isDocumentEdited { return true }
    let alert = NSAlert()
    alert.messageText = "Save changes to " + target.lastPathComponent + "?"
    for title in ["Save","Cancel","Discard"] { alert.addButton(withTitle: title) }
    switch alert.runModal() {
    case .alertFirstButtonReturn: saveCode(); return !sender.isDocumentEdited
    case .alertThirdButtonReturn: return true
    default: return false
    }
  }
  func windowWillClose(_ notification: Notification) { Self.editors.removeValue(forKey: target) }
}

private final class OmiInteractiveShell: @unchecked Sendable {
  let process = Process()
  private let keyboard = Pipe(), output = Pipe(), lock = NSLock()
  private var pending = Data()
  init(_ root:URL) throws {
    process.currentDirectoryURL = root
    process.executableURL = URL(fileURLWithPath:"/usr/bin/script")
    process.arguments = ["-q","/dev/null","/bin/zsh","-fi"]
    process.environment = ["HOME":NSHomeDirectory(),"USER":NSUserName(),"SHELL":"/bin/zsh","PATH":"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin","TERM":"dumb","LANG":"en_US.UTF-8","PS1":"%1~ %% ","PROMPT_EOL_MARK":""]
    process.standardInput = keyboard
    process.standardOutput = output
    process.standardError = output
    output.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let block = handle.availableData
      guard let self, !block.isEmpty else { handle.readabilityHandler=nil;return }
      self.lock.lock()
      self.pending.append(block)
      if self.pending.count > 65536 {self.pending.removeFirst(self.pending.count-65536)}
      self.lock.unlock()
    }
    try process.run()
  }
  func write(_ text:String) throws {
    guard text.utf8.count <= 4096 else {throw CocoaError(.fileWriteOutOfSpace)}
    try keyboard.fileHandleForWriting.write(contentsOf:Data(text.utf8))
  }
  func drain()->String {
    lock.lock()
    defer {lock.unlock()}
    var end = pending.count
    while end>0 && end>pending.count-4 && String(data:pending.prefix(end),encoding:.utf8)==nil {end-=1}
    if end<=pending.count-4 {end=pending.count}
    let text=String(decoding:pending.prefix(end),as:UTF8.self)
    pending.removeFirst(end)
    return text
  }
  func stop(){
    output.fileHandleForReading.readabilityHandler=nil
    try? keyboard.fileHandleForWriting.close()
    if process.isRunning {process.terminate()}
  }
  deinit {stop()}
}
