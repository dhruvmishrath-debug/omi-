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
      OmiDesktopBuddy(
        onResize: { size in
          guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { return }
          var frame = window.frame
          frame.size = NSSize(width: size, height: size * 1.04)
          window.setFrame(frame, display: true, animate: true)
        },
        onOpen: {
          NSApp.activate(ignoringOtherApps: true)
          NSApp.windows.first(where: { $0.title == "Omi" })?.makeKeyAndOrderFront(nil)
        },
        onHide: { NSApp.windows.first(where: { $0.title == "Omi mini" })?.close() }
      )
      .onAppear { configureOmiMiniWindow(attempt: 0) }
    }
    .windowStyle(.hiddenTitleBar)
    .defaultSize(width: 150, height: 156)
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
  miniWindow.isMovableByWindowBackground = true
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

private struct OmiDesktopBuddy: View {
  let onResize: (CGFloat) -> Void
  let onOpen: () -> Void
  let onHide: () -> Void
  @State private var isHovered = false
  @State private var isBreathing = false
  @State private var lastDragTranslation = CGSize.zero
  @State private var miniSize: CGFloat = {
    let saved = UserDefaults.standard.double(forKey: "omi.miniSize")
    return saved == 0 ? 150 : CGFloat(saved)
  }()

  private func resize(to size: CGFloat) {
    miniSize = size
    onResize(size)
  }

  private var mascot: NSImage? { NSImage(named: NSImage.Name("OmiMascot")) }

  var body: some View {
    VStack(spacing: 4) {
      Group {
        if let mascot {
          Image(nsImage: mascot)
            .resizable()
            .interpolation(.none)
            .scaledToFit()
        } else {
          Text("🔥").font(.system(size: 76))
        }
      }
      .frame(width: miniSize * 0.63, height: miniSize * 0.72)
      .scaleEffect(isHovered ? 1.055 : (isBreathing ? 1.035 : 0.98))
      .offset(y: isBreathing ? -2 : 2)
      .contentShape(Rectangle())
      .onTapGesture(perform: onOpen)
      .shadow(color: Color.orange.opacity(isBreathing ? 0.28 : 0.12), radius: isBreathing ? 10 : 4, y: 2)
      .gesture(
        DragGesture(minimumDistance: 2)
          .onChanged { value in
            guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { return }
            let delta = CGSize(
              width: value.translation.width - lastDragTranslation.width,
              height: value.translation.height - lastDragTranslation.height
            )
            window.setFrameOrigin(NSPoint(x: window.frame.origin.x + delta.width, y: window.frame.origin.y - delta.height))
            lastDragTranslation = value.translation
          }
          .onEnded { _ in lastDragTranslation = .zero }
      )
      .help("Click to open Omi · Drag to move")

      HStack(spacing: 0) {
          Button(action: onOpen) {
            Image(systemName: "square.and.pencil")
              .font(.system(size: 17, weight: .medium))
              .frame(width: 38, height: 32)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .help("Open Omi to write")

          Divider().frame(height: 19)

          Button(action: onOpen) {
            Image(systemName: "waveform")
              .font(.system(size: 17, weight: .medium))
              .frame(width: 38, height: 32)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .help("Open Omi voice controls")

          Divider().frame(height: 19)

          Menu {
            Button("Open Omi", action: onOpen)
            Divider()
            Menu("Mini size") {
              Button("Small") { resize(to: 125) }
              Button("Medium") { resize(to: 150) }
              Button("Large") { resize(to: 190) }
            }
            Button("Hide mini", action: onHide)
          } label: {
            Image(systemName: "chevron.down")
              .font(.system(size: 14, weight: .medium))
              .frame(width: 38, height: 32)
              .contentShape(Rectangle())
          }
          .menuStyle(.borderlessButton)
          .menuIndicator(.hidden)
          .help("More Omi mini options")
        }
        .foregroundStyle(.white)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().stroke(.white.opacity(0.18), lineWidth: 1))
        .shadow(color: .black.opacity(0.2), radius: 10, y: 4)
      }
    .frame(width: miniSize, height: miniSize * 1.04)
    .background(Color.clear)
    .onHover { isHovered = $0 }
    .animation(.easeInOut(duration: 1.25).repeatForever(autoreverses: true), value: isBreathing)
    .animation(.spring(response: 0.28, dampingFraction: 0.65), value: isHovered)
    .onAppear {
      isBreathing = true
      let saved = UserDefaults.standard.double(forKey: "omi.miniSize")
      onResize(saved == 0 ? 150 : CGFloat(saved))
    }
    .onReceive(NotificationCenter.default.publisher(for: Notification.Name("OmiMiniSizeChanged"))) { event in
      guard let saved = event.userInfo?["size"] as? NSNumber else { return }
      resize(to: CGFloat(saved.doubleValue))
    }
  }
}

// MARK: - React Native Delegate

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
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
