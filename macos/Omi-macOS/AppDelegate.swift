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
        .onOpenURL { url in
          guard url.absoluteString == "omi-desktop://return" else { return }
          openWindow(id: "main")
          NSApp.activate(ignoringOtherApps: true)
          let main = NSApp.windows.first(where: { $0.title == "Omi" })
          main?.deminiaturize(nil)
          main?.makeKeyAndOrderFront(nil)
        }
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

private final class OmiCloseProxy: NSObject, NSWindowDelegate {
  weak var original: NSWindowDelegate?
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    sender.orderOut(nil)
    return false
  }
  override func responds(to selector: Selector!) -> Bool {
    super.responds(to: selector) || original?.responds(to: selector) == true
  }
  override func forwardingTarget(for selector: Selector!) -> Any? {
    original?.responds(to: selector) == true ? original : super.forwardingTarget(for: selector)
  }
}

class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
  private var statusItem: NSStatusItem?
  private var reopenMain: (() -> Void)?
  private var closeProxy: OmiCloseProxy?

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    revealMain()
    return false
  }

  private func revealMain() {
    NSApp.unhide(nil)
    NSApp.activate(ignoringOtherApps: true)
    if let window = NSApp.windows.first(where: { $0.title == "Omi" }) {
      if window.isMiniaturized { window.deminiaturize(nil) }
      window.makeKeyAndOrderFront(nil)
    } else { reopenMain?() }
  }

  private func installMenu() {
    guard statusItem == nil else { return }
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    statusItem = item
    let file = Bundle.main.bundleURL.appendingPathComponent("Contents/Resources/assets/assets/omi-code-mark.png")
    if let icon = NSImage(contentsOf: file) {
      icon.size = NSSize(width: 26, height: 14)
      icon.isTemplate = true
      item.button?.image = icon
    } else { item.button?.title = "Omi" }
    item.button?.toolTip = "Omi"
    item.button?.setAccessibilityLabel("Omi")
    let menu = NSMenu(title: "Omi")
    menu.delegate = self
    item.menu = menu
    menuNeedsUpdate(menu)
  }

  func menuNeedsUpdate(_ menu: NSMenu) {
    menu.removeAllItems()
    func add(_ title: String, _ symbol: String, _ action: String) {
      let entry = menu.addItem(withTitle:title, action:#selector(menuAction(_:)), keyEquivalent:"")
      entry.target = self
      entry.representedObject = action
      entry.image = NSImage(systemSymbolName:symbol, accessibilityDescription:nil)
    }
    add("Open Omi","macwindow","open")
    add("New Chat","square.and.pencil","desktopNew")
    add("Recent Chats","clock","recent")
    let recent = NSMenu()
    let chats = OmiMiniStore.shared.state.recentChats
    if chats.isEmpty { recent.addItem(withTitle:"No recent chats",action:nil,keyEquivalent:"") }
    for chat in chats.prefix(12) {
      let title = chat.replacingOccurrences(of:"\n",with:" ")
      let entry = recent.addItem(withTitle:String(title.prefix(52)) + (title.count > 52 ? "…" : ""),action:#selector(menuAction(_:)),keyEquivalent:"")
      entry.target = self
      entry.representedObject = "desktopRecent"
      entry.identifier = NSUserInterfaceItemIdentifier(chat)
    }
    menu.items.last?.submenu = recent
    add("Omi Code","chevron.left.forwardslash.chevron.right","desktopCode")
    menu.addItem(.separator())
    let visible = miniPanel?.isVisible == true
    add(visible ? "Hide Mini" : "Show Mini",visible ? "eye.slash" : "eye","mini")
    add("Settings…","gearshape","desktopSettings")
    menu.addItem(.separator())
    add("Quit Omi","power","quit")
  }

  @MainActor @objc private func menuAction(_ sender: NSMenuItem) {
    guard let action = sender.representedObject as? String else { return }
    if action == "quit" { NSApp.terminate(nil); return }
    if action == "mini", let panel = miniPanel {
      let hide = panel.isVisible
      UserDefaults.standard.set(hide,forKey:"omi.miniHidden")
      if hide { panel.orderOut(nil) } else { panel.orderFrontRegardless() }
      OmiMiniStore.shared.send(hide ? "miniHidden" : "miniShown")
      return
    }
    revealMain()
    if action != "open" {
      OmiMiniStore.shared.send(action,fields: sender.identifier.map { ["chat":$0.rawValue] } ?? [:])
    }
  }


  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    OmiCodeWindow.confirmQuit() ? .terminateNow : .terminateCancel
  }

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
    reopenMain = openMain
    installMenu()
    DispatchQueue.main.async { [weak self] in
      guard let self, let window = NSApp.windows.first(where: { $0.title == "Omi" }),
            !(window.delegate is OmiCloseProxy) else { return }
      let proxy = OmiCloseProxy()
      proxy.original = window.delegate
      self.closeProxy = proxy
      window.delegate = proxy
    }
    if let miniPanel {
      if !miniPanel.isVisible && !UserDefaults.standard.bool(forKey:"omi.miniHidden") { miniPanel.orderFrontRegardless() }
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
    if !UserDefaults.standard.bool(forKey:"omi.miniHidden") { panel.orderFrontRegardless() }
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
    let code = CommandLine.arguments.contains("--omi-code")
    return factory.rootViewFactory.view(withModuleName: "Omi", initialProperties: [
      "startInCode": code,
      "initialFile": code ? UserDefaults.standard.string(forKey: "omi.initialFile") ?? "" : ""
    ])
  }

  func updateNSView(_ nsView: NSView, context: Context) {}
}
