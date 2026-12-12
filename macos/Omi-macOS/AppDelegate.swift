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
        .onAppear { openWindow(id: "omi-mini") }
    }
    .defaultSize(width: 1280, height: 720)

    Window("Omi mini", id: "omi-mini") {
      OmiDesktopBuddy(onOpen: {
        openWindow(id: "main")
        NSApp.activate(ignoringOtherApps: true)
        NSApp.windows.first(where: { $0.title == "Omi" })?.makeKeyAndOrderFront(nil)
      })
      .onAppear { configureOmiMiniWindow(attempt: 0) }
    }
    .windowStyle(.hiddenTitleBar)
    .defaultSize(width: 154, height: 156)
    .windowResizability(.contentSize)
  }
}

private func configureOmiMiniWindow(attempt: Int) {
  guard let miniWindow = NSApp.windows.first(where: { $0.title == "Omi mini" }) else {
    guard attempt < 10 else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { configureOmiMiniWindow(attempt: attempt + 1) }
    return
  }
  miniWindow.level = .floating
  miniWindow.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
  miniWindow.isOpaque = false
  miniWindow.backgroundColor = .clear
  miniWindow.hasShadow = false
  miniWindow.titlebarAppearsTransparent = true
  miniWindow.isMovableByWindowBackground = false
  miniWindow.standardWindowButton(.closeButton)?.isHidden = true
  miniWindow.standardWindowButton(.miniaturizeButton)?.isHidden = true
  miniWindow.standardWindowButton(.zoomButton)?.isHidden = true
  miniWindow.contentView?.wantsLayer = true
  miniWindow.contentView?.layer?.isOpaque = false
  miniWindow.contentView?.layer?.backgroundColor = NSColor.clear.cgColor
}

// MARK: - App Delegate

class AppDelegate: NSObject, NSApplicationDelegate {
  private var reactNativeDelegate: ReactNativeDelegate!
  var reactNativeFactory: RCTReactNativeFactory!
  private var activationObservers: [NSObjectProtocol] = []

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
    activationObservers.append(center.addObserver(forName: NSApplication.didBecomeActiveNotification, object: NSApp, queue: .main) { _ in
      NSApp.windows.first(where: { $0.title == "Omi mini" })?.level = .normal
    })
    activationObservers.append(center.addObserver(forName: NSApplication.didResignActiveNotification, object: NSApp, queue: .main) { _ in
      NSApp.windows.first(where: { $0.title == "Omi mini" })?.level = .floating
    })
  }

  deinit { activationObservers.forEach(NotificationCenter.default.removeObserver) }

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
