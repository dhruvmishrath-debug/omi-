import Foundation
import Security
import React
import AppKit
import ServiceManagement
import UserNotifications

@objc(OmiSecureStore)
class OmiSecureStore: NSObject {
  static func requiresMainQueueSetup() -> Bool { false }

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
      guard let destination, ["http", "https", "facetime"].contains(scheme) else {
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
      let applicationURL: URL? = browser ? nil : Self.findApplication(named: appName)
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
    let wanted = name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
    let roots = ["/Applications", "/System/Applications", "\(NSHomeDirectory())/Applications"]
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

  @objc(getPreference:resolver:rejecter:)
  func getPreference(_ key: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(UserDefaults.standard.string(forKey: "omi.\(key)"))
  }

  @objc(setPreference:value:resolver:rejecter:)
  func setPreference(_ key: String, value: String, resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    UserDefaults.standard.set(value, forKey: "omi.\(key)")
    resolve(true)
  }

  @objc(getMiniVisible:rejecter:)
  func getMiniVisible(resolver resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(NSApp.windows.first(where: { $0.title == "Omi mini" })?.isVisible ?? false)
  }

  @objc(setMiniVisible:resolver:rejecter:)
  func setMiniVisible(_ visible: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { resolve(false); return }
      if visible { window.orderFrontRegardless() } else { window.orderOut(nil) }
      resolve(true)
    }
  }

  @objc(setMiniSize:resolver:rejecter:)
  func setMiniSize(_ size: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    let requested = size.doubleValue
    guard [125.0, 150.0, 190.0].contains(requested) else {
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

  /// Omi's bundled terminal agent (agent/myagent.py), OpenCode-style.
  /// Free with local Ollama/llama.cpp; with a cloud provider the caller's
  /// Keychain key is passed in the process environment only (never in argv,
  /// never written to myagent's config). `--yes` is set because the app has
  /// already shown its approval dialog for this workspace task.
  @objc(runMyAgent:directory:provider:model:baseUrl:apiKey:mode:resolver:rejecter:)
  func runMyAgent(_ prompt: String, directory: String, provider: String, model: String, baseUrl: String, apiKey: String, mode: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let script = Self.findMyAgentScript() else {
        reject("myagent_missing", "Omi's terminal agent (agent/myagent.py) was not found. In a Terminal run `./agent/myagent doctor` from the Omi project, or rebuild Omi, then try Code mode again.", nil)
        return
      }
      let python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"].first(where: { FileManager.default.isExecutableFile(atPath: $0) }) ?? "/usr/bin/env"
      var arguments = python == "/usr/bin/env" ? ["python3", "-u", script] : ["-u", script]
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
        try process.run()
        // Drain stderr concurrently so a chatty agent cannot deadlock on a
        // full pipe buffer while stdout is being read.
        let errDone = DispatchSemaphore(value: 0)
        let errBox = OmiMyAgentErrorBox()
        DispatchQueue.global(qos: .utility).async {
          errBox.data = errPipe.fileHandleForReading.readDataToEndOfFile()
          errDone.signal()
        }
        let rawOut = outPipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let hasError = errDone.wait(timeout: .now() + 5) == .success
        let text = String(data: rawOut, encoding: .utf8) ?? ""
        let detail = hasError ? (String(data: errBox.data, encoding: .utf8) ?? "") : ""
        guard process.terminationStatus == 0 else {
          let message = detail.trimmingCharacters(in: .whitespacesAndNewlines)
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

  @objc(runOpenCode:directory:model:agent:resolver:rejecter:)
  func runOpenCode(_ prompt: String, directory: String, model: String, agent: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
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
      arguments.append(prompt)
      process.arguments = arguments
      var env = ProcessInfo.processInfo.environment
      env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
      process.environment = env
      if !directory.isEmpty, FileManager.default.fileExists(atPath: directory) {
        process.currentDirectoryURL = URL(fileURLWithPath: directory, isDirectory: true)
      } else {
        process.currentDirectoryURL = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
      }
      let output = Pipe()
      process.standardOutput = output
      process.standardError = output
      do {
        try process.run()
        let raw = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let text = String(data: raw, encoding: .utf8) ?? ""
        guard process.terminationStatus == 0 else {
          var detail = ""
          for line in text.split(separator: "\n") {
            guard let data = String(line).data(using: .utf8), let event = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { continue }
            if let error = event["error"] as? [String: Any], let message = error["message"] as? String { detail = message; break }
            if let message = event["message"] as? String { detail = message; break }
          }
          if detail.isEmpty { detail = text.trimmingCharacters(in: .whitespacesAndNewlines) }
          reject("opencode_failed", detail.isEmpty ? "OpenCode exited with status \(process.terminationStatus). Check `opencode auth list` and your model configuration." : detail, nil)
          return
        }
        var answer = ""
        for line in text.split(separator: "\n") {
          guard let data = String(line).data(using: .utf8),
                let event = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { continue }
          let part = event["part"] as? [String: Any]
          if event["type"] as? String == "text", let value = (part?["text"] as? String) ?? (event["text"] as? String) { answer += value }
        }
        if answer.isEmpty { answer = text.trimmingCharacters(in: .whitespacesAndNewlines) }
        if answer.isEmpty { reject("opencode_empty", "OpenCode returned no answer.", nil) }
        else { resolve(answer) }
      } catch {
        reject("opencode_launch", error.localizedDescription, error)
      }
    }
  }
}

/// Carries stderr bytes from the concurrent drain queue back to the caller.
/// Only read after the drain semaphore signals (or times out at process exit).
private final class OmiMyAgentErrorBox: @unchecked Sendable {
  var data = Data()
}
