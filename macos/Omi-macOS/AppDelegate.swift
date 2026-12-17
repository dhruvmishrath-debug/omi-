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
      ReactNativeView(factory: appDelegate.reactNativeFactory)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onAppear {
          appDelegate.showOmiMiniPanel {
            openWindow(id: "main")
            NSApp.activate(ignoringOtherApps: true)
            NSApp.windows.first(where: { $0.title == "Omi" })?.makeKeyAndOrderFront(nil)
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
  private var openSkyPanel: NSPanel?
  private var pointerRevision = 0
  private var desktopRunning = false
  private let openSkyPointer = OmiOpenSkyPointerState()
  private var openSkyObserver: NSObjectProtocol?
  private var activationObservers: [NSObjectProtocol] = []
  private var workspaceObservers: [NSObjectProtocol] = []

  override init() {
    super.init()

    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    let center = NotificationCenter.default
    activationObservers.append(center.addObserver(forName: Notification.Name("OmiPointerFrame"), object: nil, queue: .main) { [weak self] note in
      guard let self, self.desktopRunning, let location = note.object as? NSValue else { return }
      self.drawPointer(location.pointValue, pulse: note.userInfo?["pulse"] as? Bool == true)
    })
    openSkyObserver = center.addObserver(forName: Notification.Name("OmiOpenSkyEvent"), object: nil, queue: .main) { [weak self] note in
      self?.handleOpenSkyEvent(note.userInfo ?? [:])
    }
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

  private func drawPointer(_ location: CGPoint, pulse: Bool = false) {
    // Quartz uses global points from the top left of the primary display.
    guard let primary = NSScreen.screens.first else { return }
    let screenPoint = CGPoint(x: location.x, y: primary.frame.maxY - location.y)
    let screen = NSScreen.screens.first { $0.frame.contains(screenPoint) } ?? primary
    let point = CGPoint(x: screenPoint.x - screen.frame.minX, y: screen.frame.maxY - screenPoint.y)
    let needsOrder = openSkyPanel?.isVisible != true || openSkyPanel?.frame != screen.frame
    openSkyPointer.show(at: point, label: "Omi", pulse: pulse)
    if needsOrder { showOpenSkyPanel(on: screen) }
    if pulse {
      let revision = pointerRevision
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.24) { [weak self] in
        guard let self, self.pointerRevision == revision else { return }
        self.openSkyPointer.pulse = false
      }
    }
  }

  private func handleOpenSkyEvent(_ event: [AnyHashable: Any]) {
    let type = event["type"] as? String ?? ""
    if type == "pointerStart" {
      pointerRevision += 1
      desktopRunning = true
      if let point = CGEvent(source: nil)?.location { drawPointer(point) }
      return
    }
    let stopped = type == "status" && ["Stopped by you", "Stopped"].contains(event["text"] as? String ?? "")
    guard desktopRunning, stopped || ["finished", "error", "pointerEnd"].contains(type) else { return }
    desktopRunning = false
    let revision = pointerRevision
    DispatchQueue.main.asyncAfter(deadline: .now() + (stopped ? 0 : 0.9)) { [weak self] in
      guard let self, self.pointerRevision == revision else { return }
      self.openSkyPointer.hide()
      self.openSkyPanel?.orderOut(nil)
    }
  }

  private func showOpenSkyPanel(on screen: NSScreen) {
    let panel: NSPanel
    if let existing = openSkyPanel {
      panel = existing
      if panel.frame != screen.frame { panel.setFrame(screen.frame, display: true) }
    } else {
      panel = NSPanel(contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
      panel.title = "Omi desktop control"
      panel.level = .screenSaver
      panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
      panel.hidesOnDeactivate = false
      panel.isOpaque = false
      panel.backgroundColor = .clear
      panel.hasShadow = false
      panel.ignoresMouseEvents = true
      let hosting = NSHostingView(rootView: OmiOpenSkyPointerView(state: openSkyPointer))
      hosting.wantsLayer = true
      hosting.layer?.isOpaque = false
      hosting.layer?.backgroundColor = NSColor.clear.cgColor
      panel.contentView = hosting
      openSkyPanel = panel
    }
    panel.orderFrontRegardless()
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
    if let openSkyObserver { NotificationCenter.default.removeObserver(openSkyObserver) }
  }

}

private final class OmiOpenSkyPointerState: ObservableObject {
  @Published var point: CGPoint?
  @Published var label = ""
  @Published var pulse = false

  func show(at point: CGPoint, label: String, pulse: Bool) {
    self.point = point
    self.label = label
    self.pulse = pulse
  }

  func hide() { point = nil; label = ""; pulse = false }
}

private struct OmiOpenSkyPointerView: View {
  @ObservedObject var state: OmiOpenSkyPointerState

  var body: some View {
    GeometryReader { geometry in
      ZStack(alignment: .topLeading) {
        if let point = state.point {
          Circle()
            .stroke(Color.orange.opacity(state.pulse ? 1 : 0.6), lineWidth: state.pulse ? 3 : 1.5)
            .frame(width: state.pulse ? 48 : 22, height: state.pulse ? 48 : 22)
            .animation(.easeOut(duration: 0.18), value: state.pulse)
            .position(x: point.x, y: point.y)
            .shadow(color: .black.opacity(0.65), radius: 3)
          Image(systemName: "cursorarrow")
            .font(.system(size: 28, weight: .bold))
            .foregroundStyle(Color(red: 1, green: 0.56, blue: 0.28))
            .shadow(color: .black.opacity(0.85), radius: 3, x: 1, y: 2)
            .position(x: point.x + 7, y: point.y + 13)
          if !state.label.isEmpty {
            Text(state.label)
              .font(.system(size: 12, weight: .semibold))
              .foregroundStyle(.white)
              .padding(.horizontal, 9)
              .padding(.vertical, 5)
              .background(.black.opacity(0.82), in: Capsule())
              .position(x: max(28, min(point.x + 44, geometry.size.width - 28)), y: point.y + 50 > geometry.size.height ? point.y - 24 : point.y + 32)
          }
        }
      }
      .frame(width: geometry.size.width, height: geometry.size.height)
      .background(Color.clear)
    }
    .background(Color.clear)
    .allowsHitTesting(false)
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
