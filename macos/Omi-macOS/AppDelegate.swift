import SwiftUI
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
struct OmiApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
  @Environment(\.openWindow) private var openWindow

  var body: some Scene {
    Window("Omi", id: "main") {
      if CommandLine.arguments.contains("--omi-mini-smoke") {
        Color.clear.frame(width: 1, height: 1)
          .task {
            let passed = MiniRenderCheck.run()
            let result = passed ? "OMI_MINI_RENDER_OK\n" : "OMI_MINI_RENDER_FAILED\n"
            FileHandle.standardError.write(Data(result.utf8))
            NSApp.terminate(nil)
          }
      } else {
        ReactNativeView(factory: appDelegate.reactNativeFactory)
        .frame(minWidth: 540, maxWidth: .infinity, minHeight: 420, maxHeight: .infinity)
        .onAppear {
          appDelegate.showOmiMiniPanel {
            openWindow(id: "main")
            NSApp.activate(ignoringOtherApps: true)
            NSApp.windows.first(where: { $0.title == "Omi" })?.makeKeyAndOrderFront(nil)
          }
        }
      }
    }
    .defaultSize(width: 1280, height: 720)
  }
}

// The borderless companion needs keyboard focus without activating Omi's main window.
final class OmiMiniPanel: NSPanel {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { false }

  override func performKeyEquivalent(with event: NSEvent) -> Bool {
    if event.modifierFlags.intersection([.command, .option, .shift, .control]) == .command,
       let editor = firstResponder as? NSTextView, editor.isEditable {
      switch event.charactersIgnoringModifiers?.lowercased() {
      case "v": editor.pasteAsPlainText(nil); return true
      case "c": editor.copy(nil); return true
      case "x": editor.cut(nil); return true
      case "a": editor.selectAll(nil); return true
      default: break
      }
    }
    return super.performKeyEquivalent(with: event)
  }
}

// MARK: - App Delegate

class AppDelegate: NSObject, NSApplicationDelegate {
  private var reactNativeDelegate: ReactNativeDelegate!
  var reactNativeFactory: RCTReactNativeFactory!
  private var miniPanel: NSPanel?
  private var outsideMonitors: [Any] = []

  private func observeOutsideClicks(_ panel: NSPanel) {
    outsideMonitors.forEach { NSEvent.removeMonitor($0) }
    let clicks: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
    let dismiss = { NotificationCenter.default.post(name: Notification.Name("OmiMiniOutside"), object: nil) }
    let local = NSEvent.addLocalMonitorForEvents(matching: clicks) { [weak panel] event in
      if event.window !== panel && event.window?.sheetParent !== panel { dismiss() }
      return event
    }
    let global = NSEvent.addGlobalMonitorForEvents(matching: clicks) { _ in dismiss() }
    outsideMonitors = [local, global].compactMap { $0 }
  }
  private var activationObservers: [NSObjectProtocol] = []
  private var workspaceObservers: [NSObjectProtocol] = []

  override init() {
    super.init()
    if CommandLine.arguments.contains("--omi-mini-smoke") { return }

    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    if CommandLine.arguments.contains("--omi-mini-smoke") { return }
    let center = NotificationCenter.default
    activationObservers.append(center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: NSApp, queue: .main) { _ in
      self.updateOmiMiniPanelLevel()
    })
    activationObservers.append(center.addObserver(forName: NSApplication.didResignActiveNotification, object: NSApp, queue: .main) { _ in
      self.updateOmiMiniPanelLevel()
    })
    for name in [NSWindow.didMiniaturizeNotification, NSWindow.didDeminiaturizeNotification] {
      activationObservers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
        guard (note.object as? NSWindow)?.title == "Omi" else { return }
        self?.updateOmiMiniPanelLevel()
      })
    }
    activationObservers.append(center.addObserver(forName: .omiMiniPreferredSizeDidChange, object: nil, queue: .main) { [weak self] note in
      guard let self,
            let width = note.userInfo?["width"] as? CGFloat,
            let height = note.userInfo?["height"] as? CGFloat,
            width > 0, height > 0,
            let panel = self.miniPanel else { return }
      let current = panel.contentView?.frame.size ?? .zero
      guard abs(current.width - width) > 1 || abs(current.height - height) > 1 else { return }
      panel.setContentSize(NSSize(width: width, height: height))
    })

    let workspaceCenter = NSWorkspace.shared.notificationCenter
    workspaceObservers.append(workspaceCenter.addObserver(forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main) { [weak self] notification in
      // Reassert the Mini after macOS finishes bringing another desktop app forward.
      let activeApp = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
      let isOmiActive = activeApp?.bundleIdentifier == Bundle.main.bundleIdentifier
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
        self?.updateOmiMiniPanelLevel(omiIsActive: isOmiActive)
      }
    })
  }

  func showOmiMiniPanel(openMain: @escaping () -> Void) {
    if let miniPanel {
      if !miniPanel.isVisible { miniPanel.orderFrontRegardless() }
      return
    }

    let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
    let panel = OmiMiniPanel(
      contentRect: NSRect(x: screen.maxX - 210, y: screen.maxY - 230, width: 170, height: 170),
      styleMask: [.borderless, .nonactivatingPanel],
      backing: .buffered,
      defer: false
    )
    panel.title = "Omi mini"
    panel.level = .floating
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    panel.hidesOnDeactivate = false
    panel.isFloatingPanel = true
    panel.becomesKeyOnlyIfNeeded = true
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.isMovableByWindowBackground = false
    panel.acceptsMouseMovedEvents = true

    let hostingView = NSHostingView(rootView: OmiDesktopBuddy(onOpen: openMain))
    hostingView.sizingOptions = [.preferredContentSize]
    hostingView.wantsLayer = true
    hostingView.layer?.isOpaque = false
    hostingView.layer?.backgroundColor = NSColor.clear.cgColor
    panel.contentView = hostingView

    miniPanel = panel
    observeOutsideClicks(panel)
    panel.orderFrontRegardless()
    updateOmiMiniPanelLevel()
  }

  private func updateOmiMiniPanelLevel(omiIsActive: Bool = NSApp.isActive) {
    guard let miniPanel else { return }
    miniPanel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    miniPanel.hidesOnDeactivate = false
    miniPanel.level = NSWindow.Level(rawValue: NSWindow.Level.floating.rawValue + 1)
    if miniPanel.isVisible { miniPanel.orderFrontRegardless() }
  }

  deinit {
    activationObservers.forEach(NotificationCenter.default.removeObserver)
    workspaceObservers.forEach(NSWorkspace.shared.notificationCenter.removeObserver)
  }

}

// MARK: - React Native Delegate

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    bundleURL()
  }

  override func bundleURL() -> URL? {
    if let embeddedBundle = Bundle.main.url(forResource: "main", withExtension: "jsbundle") {
      return embeddedBundle
    }
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    return nil
#endif
  }
}

// MARK: - React Native SwiftUI View

struct ReactNativeView: NSViewRepresentable {
  let factory: RCTReactNativeFactory

  func makeNSView(context: Context) -> NSView {
    factory.rootViewFactory.view(withModuleName: "Omi")
  }

  func updateNSView(_ nsView: NSView, context: Context) {}
}
