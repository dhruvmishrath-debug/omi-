import SwiftUI

extension Notification.Name {
  static let omiMiniCommand = Notification.Name("OmiMiniCommand")
  static let omiMiniPreferredSizeDidChange = Notification.Name("OmiMiniPreferredSizeDidChange")
}

private struct OmiMiniPreferredSizeKey: PreferenceKey {
  static var defaultValue: CGSize = .zero

  static func reduce(value: inout CGSize, nextValue: () -> CGSize) {
    value = nextValue()
  }
}

struct OmiMiniState: Decodable, Equatable {
  struct WorkStarter: Decodable, Equatable, Identifiable {
    let id: String
    let label: String
    let prompt: String
  }

  struct Outcome: Decodable, Equatable {
    let id: Int
    let kind: Kind

    enum Kind: String, Decodable { case success, error, cancelled }
  }

  struct Reply: Decodable, Equatable {
    let id: String
    let prompt: String
    let text: String
    let error: Bool?
  }

  struct Approval: Decodable, Equatable {
    let id: Int
    let title: String
    let message: String
    let action: String
  }

  struct Voice: Decodable, Equatable {
    var listening = false
    var starting = false
    var finishing = false
    var holdToTalk = false
    var error = ""
    var text = ""
    var revision = 0
  }

  var ready = false
  var startupError = ""
  var busy = false
  var model = ""
  var workspace = ""
  var runningTitle = ""
  var status = ""
  var phase: OmiMascotPose?
  var outcome: Outcome?
  var reply: Reply?
  var chat: String?
  var recentChats: [String] = []
  var access = "ask-every-time"
  var tools: [WorkStarter] = []
  var approval: Approval?
  var voice = Voice()
}

@MainActor
final class OmiMiniStore: ObservableObject {
  static let shared = OmiMiniStore()
  @Published var state = OmiMiniState()
  var voiceDraft = ""

  func send(_ action: String, fields: [String: Any] = [:]) {
    var info = fields
    info["action"] = action
    NotificationCenter.default.post(name: .omiMiniCommand, object: nil, userInfo: info)
  }
}

private enum MiniPalette {
  static let surface = Color(red: 32 / 255, green: 31 / 255, blue: 31 / 255)
  static let ink = Color(red: 1, green: 0.97, blue: 0.93)
  static let accent = Color(red: 1, green: 173 / 255, blue: 120 / 255)
}

private extension View {
  func miniCard(radius: CGFloat = 18) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    return background(MiniPalette.surface, in: shape)
      .overlay(shape.strokeBorder(.white.opacity(0.14)).allowsHitTesting(false))
      .shadow(color: .black.opacity(0.2), radius: 5, y: 2)
  }
}

private struct MiniHover: ViewModifier {
  let radius: CGFloat
  @State private var hovered = false

  func body(content: Content) -> some View {
    content
      .background(.white.opacity(hovered ? 0.08 : 0), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
      .onHover { hovered = $0 }
  }
}

/// WindowServer supplies front-to-back bounds without reading screen pixels.
private struct KhushiPerch: Equatable {
  let id: CGWindowID
  let fraction: CGFloat
  var frame: CGRect

  static func windows(below panel: NSWindow) -> [(CGWindowID, CGRect)] {
    guard let top = NSScreen.screens.first?.frame.maxY,
          let entries = CGWindowListCopyWindowInfo([.optionOnScreenBelowWindow, .excludeDesktopElements],
            CGWindowID(panel.windowNumber)) as? [[String: Any]] else { return [] }
    return entries.compactMap { item in
      guard item[kCGWindowLayer as String] as? Int == 0,
            let id = item[kCGWindowNumber as String] as? CGWindowID,
            let bounds = item[kCGWindowBounds as String] as? NSDictionary,
            let rect = CGRect(dictionaryRepresentation: bounds), rect.width >= 100, rect.height >= 70
      else { return nil }
      return (id, CGRect(x: rect.minX, y: top - rect.maxY, width: rect.width, height: rect.height))
    }
  }

  // Fit head-to-palm height in the available space. At the menu bar
  // use the top of the tab row, one Safari toolbar below the window top.
  func layout(side: CGFloat) -> (center: CGPoint, extent: CGFloat) {
    let x = frame.minX + fraction * frame.width
    let screen = NSScreen.screens.first { $0.frame.contains(CGPoint(x: x, y: frame.maxY - 1)) }
    let top = screen?.visibleFrame.maxY ?? frame.maxY + side
    return Self.fit(x: x, edge: frame.maxY, top: top, side: side)
  }

  static func fit(x: CGFloat, edge: CGFloat, top: CGFloat, side: CGFloat) -> (center: CGPoint, extent: CGFloat) {
    let handLine = top - edge < 48 ? min(edge, top) - 52 : edge
    let extent = min(side, (top - handLine - 1) / (0.5 + KhushiSeated.palmOffset))
    return (CGPoint(x: x, y: handLine + extent * KhushiSeated.palmOffset), extent)
  }

  static func match(_ point: CGPoint, side: CGFloat, below panel: NSWindow) -> Self? {
    for (id, frame) in windows(below: panel) where point.x >= frame.minX && point.x <= frame.maxX {
      let candidate = Self(id: id, fraction: (point.x - frame.minX) / frame.width, frame: frame)
      let y = candidate.layout(side: side).center.y
      if abs(point.y - y) <= 34 || (point.y < y && frame.maxY - point.y <= side / 2 + 16) { return candidate }
      if frame.contains(point) { break }
    }
    return nil
  }
}

struct OmiDesktopBuddy: View {
  @State private var perch: KhushiPerch?
  private enum Mode: String, CaseIterable {
    case ask = "Ask", plan = "Plan", code = "Code"
  }

  private enum Access: String, CaseIterable {
    case ask = "ask-every-time", routine = "ask-sensitive", full = "full-access"

    var title: String {
      switch self {
      case .ask: "Ask for approval"
      case .routine: "Approve for me"
      case .full: "Full access"
      }
    }
  }

  let onOpen: () -> Void
  @ObservedObject private var store = OmiMiniStore.shared
  @AppStorage("omi.miniSize") private var miniSize = 150.0
  @AppStorage("omi.miniMascot") private var miniMascot = "omi"
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @FocusState private var focused: Bool
  @State private var expanded = false
  @State private var voiceOpen = false
  @State private var hovering = false
  @State private var controlsPinned = false
  @State private var optionsOpen = false
  @State private var showingRecentChats = false
  @State private var previewOpen = false
  @State private var draft = ""
  @State private var drafts: [String?: String] = [:]
  @State private var attachments: [OmiAttachment] = []
  @State private var attachmentDrafts: [String?: [OmiAttachment]] = [:]
  @State private var pickingAttachments = false
  @State private var mode = Mode.ask
  @State private var waitingFor: String?
  @State private var deliveryError = ""
  @State private var copiedLabel: String?
  @State private var copyResetTask: Task<Void, Never>?
  @State private var readReplyID: String?
  @State private var mascotAnchor: CGPoint?
  @State private var mascotOffset: CGFloat = 0
  @State private var opensAbove = false
  @State private var dragStart: CGPoint?
  @State private var lastDragPoint: CGPoint?
  @State private var dragDirection: CGFloat = 0
  @State private var dragEndedAt: Date?
  @State private var gaze: CGPoint?
  @State private var reaction: OmiMiniState.Outcome?

  private let accent = MiniPalette.accent
  private var windowPadding: CGFloat { perch == nil ? 8 : 1 }
  private var mascotExtent: CGFloat { perch?.layout(side: size * 0.72).extent ?? size * 0.72 }
  private var size: CGFloat { [125.0, 150.0, 190.0].contains(miniSize) ? miniSize : 150 }
  private var state: OmiMiniState { store.state }
  private var activeMic: Bool { state.voice.listening || state.voice.starting }
  private var voiceBusy: Bool { activeMic || state.voice.finishing }
  private var showsVoice: Bool { voiceOpen || voiceBusy }
  private var showsComposer: Bool { expanded && !showsVoice && !optionsOpen }
  private var hasUnreadReply: Bool {
    guard let reply = state.reply, !reply.text.isEmpty else { return false }
    return reply.id != readReplyID
  }
  private var pending: Bool { state.busy || waitingFor != nil }
  private var canNavigate: Bool { state.ready && !pending && !voiceBusy && !pickingAttachments }
  private var canSend: Bool { canNavigate && (!draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !attachments.isEmpty) }
  private var latestReply: OmiMiniState.Reply? {
    guard let reply = state.reply, !reply.text.isEmpty else { return nil }
    return reply
  }
  private var hasActivity: Bool { !state.status.isEmpty || latestReply != nil }
  private var showActivity: Bool { !expanded && !showsVoice && previewOpen && hasActivity }
  private var showControls: Bool {
    expanded || hovering || controlsPinned || optionsOpen || showActivity || showsVoice || hasUnreadReply || !state.status.isEmpty
  }
  private var width: CGFloat {
    if optionsOpen { return 280 }
    return showsVoice ? 308 : expanded ? 410 : showActivity ? 346 : max(154, size)
  }

  @ViewBuilder
  private var panel: some View {
    if optionsOpen { miniOptions }
    else if showsVoice { voicePanel }
    else if showsComposer { composer }
    else if showActivity { activityPreview }
  }

  private var controls: some View {
    Group {
      if showControls { toolbar }
      else { compactHandle }
    }
    .frame(height: 42)
    .offset(x: mascotOffset)
  }

  var body: some View {
    VStack(spacing: 7) {
      if opensAbove {
        panel
        controls
      }
      mascot.offset(x: mascotOffset)
      if !opensAbove {
        controls
        panel
      }
    }
    .padding(.vertical, windowPadding)
    .frame(width: width)
    .fixedSize(horizontal: false, vertical: true)
    .background {
      GeometryReader { geometry in
        Color.clear.preference(key: OmiMiniPreferredSizeKey.self, value: geometry.size)
      }
    }
    .onPreferenceChange(OmiMiniPreferredSizeKey.self) { size in
      guard size.width > 0, size.height > 0 else { return }
      NotificationCenter.default.post(name: .omiMiniPreferredSizeDidChange, object: nil,
                                      userInfo: ["width": size.width, "height": size.height])
    }
    .contentShape(Rectangle())
    .onHover { hovering = $0 }
    .foregroundStyle(MiniPalette.ink)
    .preferredColorScheme(.dark)
    .onAppear {
      store.voiceDraft = draft
      DispatchQueue.main.async { positionWindow() }
    }
    .onReceive(NotificationCenter.default.publisher(for: NSWindow.didResizeNotification)) { event in
      guard let window = event.object as? NSWindow, window.title == "Omi mini" else { return }
      // SwiftUI sizes the window to its actual content, including attachments and replies.
      DispatchQueue.main.async { positionWindow() }
    }
    .onReceive(NotificationCenter.default.publisher(for: NSApplication.didChangeScreenParametersNotification)) { _ in
      positionWindow()
    }
    .onChange(of: draft) { _, text in store.voiceDraft = text }
    .onChange(of: voiceBusy) { _, busy in
      if busy {
        optionsOpen = false
        voiceOpen = true
        focused = false
        expanded = false
        previewOpen = false
      }
    }
    .onChange(of: showsComposer) { _, visible in
      guard !visible, let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }) as? OmiMiniPanel else { return }
      focused = false
      panel.becomesKeyOnlyIfNeeded = true
      if panel.isKeyWindow { panel.resignKey() }
    }
    .onChange(of: state.voice.revision) { _, _ in
      draft = state.voice.text
    }
    .onChange(of: state.chat) { previous, current in
      if let waitingFor, waitingFor == state.reply?.id {
        drafts.removeValue(forKey: previous)
        attachmentDrafts.removeValue(forKey: previous)
      } else {
        drafts[previous] = draft.isEmpty ? nil : draft
        draft = drafts.removeValue(forKey: current) ?? ""
        attachmentDrafts[previous] = attachments.isEmpty ? nil : attachments
        attachments = attachmentDrafts.removeValue(forKey: current) ?? []
      }
    }
    .onChange(of: state.reply) { _, reply in
      if let reply, reply.id == waitingFor {
        waitingFor = nil
        draft = ""
        attachments = []
      }
      if showsComposer && reply?.text.isEmpty == false { readReplyID = reply?.id }
    }
    .onChange(of: hasActivity) { _, available in
      if !available { previewOpen = false }
    }
    .task(id: state.outcome) {
      reaction = state.outcome
      guard let outcome = reaction else { return }
      try? await Task.sleep(for: .seconds(2.2))
      guard !Task.isCancelled, reaction == outcome else { return }
      reaction = nil
    }
    .onChange(of: miniMascot) { _, _ in perch = nil }
    .task(id: perch?.id) {
      guard let id = perch?.id else { return }
      while !Task.isCancelled {
        do { try await Task.sleep(for: .milliseconds(450)) } catch { return }
        guard var seat = perch, seat.id == id,
              let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }) else { return }
        guard panel.isVisible else { continue }
        guard let entry = KhushiPerch.windows(below: panel).first(where: { $0.0 == id }) else {
          perch = nil
          return
        }
        if entry.1 != seat.frame {
          seat.frame = entry.1
          perch = seat
          positionWindow(at: seat.layout(side: size * 0.72).center)
        }
      }
    }
    .task(id: dragEndedAt) {
      guard let ended = dragEndedAt else { return }
      try? await Task.sleep(for: .milliseconds(320))
      guard !Task.isCancelled, dragEndedAt == ended else { return }
      dragEndedAt = nil
    }
    .task(id: waitingFor) {
      guard let id = waitingFor else { return }
      try? await Task.sleep(for: .seconds(3))
      guard !Task.isCancelled, waitingFor == id else { return }
      waitingFor = nil
      deliveryError = "Omi didn’t start this request. Your draft is still here."
    }
    .onExitCommand {
      if optionsOpen { optionsOpen = false }
      else { collapse() }
    }
  }

  private var compactHandle: some View {
    Button {
      controlsPinned = true
    } label: {
      Capsule()
        .fill(MiniPalette.surface.opacity(0.9))
        .overlay(Capsule().strokeBorder(.white.opacity(0.3)))
        .frame(width: 28, height: 6)
        .frame(width: 52, height: 34)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .help("Show Mini controls")
    .accessibilityLabel("Show Mini controls")
  }

  private var activityPreview: some View {
    let showingReply = state.status.isEmpty && latestReply != nil
    let title = showingReply ? (latestReply?.prompt ?? "Omi Mini") : state.runningTitle.isEmpty ? "Omi" : state.runningTitle
    let summary = showingReply
      ? latestReply?.text.split(whereSeparator: \.isWhitespace).joined(separator: " ") ?? ""
      : state.status
    let opensInMini = showingReply || state.approval != nil
    return Button {
      if opensInMini { showComposer() }
      else { openInOmi(showRunningTask: true) }
    } label: {
      HStack(spacing: 11) {
        if !state.status.isEmpty && state.approval == nil {
          ProgressView().controlSize(.small)
        } else {
          Image(systemName: state.approval != nil ? "lock.shield" : latestReply?.error == true ? "exclamationmark.circle" : "text.bubble")
            .foregroundStyle(accent)
        }
        VStack(alignment: .leading, spacing: 4) {
          Text(title).font(.system(size: 13, weight: .semibold))
          Text(summary).font(.system(size: 12)).foregroundStyle(.white.opacity(0.72))
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
        Image(systemName: "arrow.up.right")
          .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.65))
      }
      .padding(.horizontal, 14).frame(height: 55)
      .miniCard()
      .contentShape(RoundedRectangle(cornerRadius: 19))
    }
    .buttonStyle(.plain)
    .padding(.horizontal, 8)
    .accessibilityLabel(title)
    .accessibilityValue(summary)
    .accessibilityHint(opensInMini ? "Opens the message in Mini" : "Opens the main Omi window")
  }

  private var mascotPose: OmiMascotPose {
    if dragStart != nil { return .moving }
    if dragEndedAt != nil && !reduceMotion { return .landing }
    if activeMic { return .listening }
    if let phase = state.phase, phase != .idle { return phase }
    switch reaction?.kind {
    case .success: return .success
    case .error: return .error
    case .cancelled: return .resting
    case nil: return gaze != nil ? .curious : .idle
    }
  }

  // Anchor the pet in screen coordinates so a growing panel can shift away from
  // the menu bar, Dock and display edges without moving the pet with it.
  private func positionWindow(at requested: CGPoint? = nil) {
    guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { return }
    let frame = window.frame
    let cap = mascotExtent / 2 + windowPadding
    let target = requested ?? perch?.layout(side: size * 0.72).center ?? mascotAnchor ?? CGPoint(x: frame.midX, y: frame.maxY - cap)
    guard let screen = NSScreen.screens.first(where: { $0.frame.contains(target) }) ?? window.screen ?? NSScreen.main else { return }
    let bounds = screen.visibleFrame.insetBy(dx: 4, dy: perch == nil ? 4 : 0)
    let inset = max(cap, 66) // Half the toolbar width, including its shadow.
    let anchor = CGPoint(x: min(max(target.x, bounds.minX + inset), bounds.maxX - inset),
                         y: min(max(target.y, bounds.minY + cap), bounds.maxY - cap))
    let above = anchor.y < bounds.midY
    let desiredY = above ? anchor.y - cap : anchor.y + cap - frame.height
    let origin = CGPoint(x: min(max(anchor.x - frame.width / 2, bounds.minX), bounds.maxX - frame.width),
                         y: min(max(desiredY, bounds.minY), bounds.maxY - frame.height))
    mascotAnchor = anchor
    mascotOffset = anchor.x - origin.x - frame.width / 2
    opensAbove = above
    if frame.origin != origin { window.setFrameOrigin(origin) }
  }

  private var mascot: some View {
    Group {
      if miniMascot == "khushi", perch != nil {
        KhushiSeated(reduceMotion: reduceMotion)
      } else if miniMascot == "khushi" {
        KhushiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
      } else {
        OmiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
      }
    }
    .frame(width: mascotExtent, height: mascotExtent)
    .contentShape(Rectangle())
    .onContinuousHover { phase in
      switch phase {
      case .active(let location):
        let extent = mascotExtent
        gaze = CGPoint(x: location.x / extent - 0.5, y: location.y / extent - 0.5)
      case .ended:
        gaze = nil
      }
    }
    .onTapGesture { showComposer() }
    .gesture(DragGesture(minimumDistance: 4, coordinateSpace: .global)
      .onChanged { value in
        guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { return }
        let pointer = NSEvent.mouseLocation
        if let lastDragPoint, abs(pointer.x - lastDragPoint.x) >= 1 {
          dragDirection = pointer.x > lastDragPoint.x ? 1 : -1
        }
        lastDragPoint = pointer
        if dragStart == nil {
          let frame = window.frame
          let cap = mascotExtent / 2 + windowPadding
          let centerY = opensAbove ? frame.minY + cap : frame.maxY - cap
          perch = nil
          // After this first event both pointer and window use AppKit screen coordinates.
          dragStart = CGPoint(x: pointer.x - frame.midX - mascotOffset - value.translation.width,
                              y: pointer.y - centerY + value.translation.height)
        }
        if let dragStart {
          positionWindow(at: CGPoint(x: pointer.x - dragStart.x, y: pointer.y - dragStart.y))
        }
      }
      .onEnded { _ in
        if dragStart != nil, miniMascot == "khushi", let anchor = mascotAnchor,
           let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }),
           let seat = KhushiPerch.match(anchor, side: size * 0.72, below: panel) {
          perch = seat
          positionWindow(at: seat.layout(side: size * 0.72).center)
        } else if dragStart != nil { dragEndedAt = .now }
        dragStart = nil
        lastDragPoint = nil
        dragDirection = 0
        if showsComposer { focused = true }
      })
    .help("Click to chat with Omi. Drag to move Mini.")
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(miniMascot == "khushi" ? "Khushi mascot" : "Omi mascot")
    .accessibilityValue(perch == nil ? mascotPose.accessibilityText : "Sitting on window edge")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction { showComposer() }
  }

  private var toolbar: some View {
    HStack(spacing: 3) {
      iconButton(showsComposer ? (opensAbove ? "chevron.down" : "chevron.up") : "square.and.pencil", title: showsComposer ? "Collapse Mini" : "Compose in Mini", selected: showsComposer) {
        if showsComposer { collapse() }
        else { optionsOpen = false; showComposer() }
      }
      iconButton(activeMic ? "stop.fill" : "waveform", title: activeMic ? "Stop dictation" : "Dictate in Mini", selected: showsVoice) {
        optionsOpen = false
        if activeMic { store.send("stopDictation") }
        else if !state.voice.finishing {
          focused = false
          expanded = false
          previewOpen = false
          voiceOpen = true
          store.send("startDictation", fields: ["text": draft])
        }
      }
      iconButton(hasUnreadReply && !expanded && !showsVoice ? "ellipsis.circle.fill" : "ellipsis",
                 title: "Mini options", selected: optionsOpen || (hasUnreadReply && !expanded && !showsVoice)) {
        showingRecentChats = false
        optionsOpen.toggle()
      }
    }
    .padding(4)
    .miniCard(radius: 21)
  }

  private var voicePanel: some View {
    let status = state.voice.starting ? "Starting microphone…"
      : state.voice.listening ? "Listening…"
      : state.voice.finishing ? "Finishing transcription…"
      : state.voice.error.isEmpty ? "Microphone off" : "Dictation unavailable"
    let detail = !state.voice.error.isEmpty ? state.voice.error
      : state.voice.listening ? (state.voice.holdToTalk ? "Release Fn to send your command" : "Click stop when finished")
      : voiceBusy ? "Preparing your draft" : (draft.isEmpty ? "Hold Fn or click the mic to dictate" : "Draft saved. Click the pencil to review.")
    return HStack(spacing: 10) {
      Image(systemName: activeMic ? "waveform" : "mic")
        .font(.system(size: 16, weight: .semibold))
        .foregroundStyle(activeMic ? accent : .white.opacity(0.65))
      VStack(alignment: .leading, spacing: 3) {
        Text(status).font(.system(size: 13, weight: .semibold))
        Text(detail).font(.system(size: 11)).foregroundStyle(.white.opacity(0.73))
          .lineLimit(state.voice.error.isEmpty ? 2 : 4)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      iconButton("xmark", title: "Close dictation") { collapse() }
    }
    .padding(10)
    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
    .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(0.16)))
    .padding(.horizontal, 8)
  }

  private var miniOptions: some View {
    VStack(alignment: .leading, spacing: 3) {
      if showingRecentChats {
        optionRow("Back to Mini options", icon: "chevron.left") { showingRecentChats = false }
        Divider().padding(.vertical, 3)
        if state.recentChats.isEmpty {
          Text("No recent chats").foregroundStyle(.secondary).padding(8)
        } else {
          ScrollView {
            VStack(alignment: .leading, spacing: 3) {
              ForEach(state.recentChats, id: \.self) { chat in
                optionRow(chat, icon: chat == state.chat ? "checkmark" : "text.bubble") { navigateToChat(chat) }
                  .help(chat)
                  .disabled(!canNavigate)
              }
            }
          }
          .frame(height: CGFloat(min(state.recentChats.count, 6)) * 34)
        }
      } else {
        optionRow("New chat", icon: "plus") { navigateToChat(nil) }
          .disabled(!canNavigate)
        optionRow("Recent chats", icon: "text.bubble", trailingIcon: "chevron.right") { showingRecentChats = true }
        if hasActivity && !expanded && !showsVoice {
          optionRow(previewOpen ? "Hide activity preview" : "Show activity preview", icon: "bell") {
            optionsOpen = false
            previewOpen.toggle()
            if previewOpen, let reply = latestReply { readReplyID = reply.id }
          }
        }
        optionRow("Open Omi", icon: "arrow.up.right.square") { openInOmi() }
        Divider().padding(.vertical, 3)
        choices("Mascot") {
          mascotOption("Omi", value: "omi")
          mascotOption("Khushi", value: "khushi")
        }
        choices("Mini size") {
          sizeOption("Small", value: 125)
          sizeOption("Medium", value: 150)
          sizeOption("Large", value: 190)
        }
        .padding(.top, 6)
        Divider().padding(.vertical, 3)
        optionRow(controlsPinned ? "Unpin controls" : "Pin controls", icon: controlsPinned ? "pin.slash" : "pin") {
          controlsPinned.toggle()
          optionsOpen = false
        }
        optionRow("Hide Mini", icon: "eye.slash") {
          collapse()
          NSApp.windows.first(where: { $0.title == "Omi mini" })?.orderOut(nil)
          store.send("miniHidden")
        }
      }
    }
    .padding(10)
    .frame(width: 264)
    .miniCard()
  }

  private func optionRow(_ title: String, icon: String, trailingIcon: String? = nil, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack(spacing: 8) {
        Image(systemName: icon)
          .foregroundStyle(MiniPalette.ink.opacity(0.75))
          .frame(width: 18)
        Text(title).font(.system(size: 13, weight: .medium)).lineLimit(1)
        Spacer(minLength: 2)
        if let trailingIcon { Image(systemName: trailingIcon).font(.system(size: 10)) }
      }
      .frame(height: 30)
      .padding(.horizontal, 8)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .modifier(MiniHover(radius: 8))
  }

  private func choices<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      Text(title)
        .font(.system(size: 11, weight: .semibold))
        .foregroundStyle(MiniPalette.ink.opacity(0.69))
        .padding(.horizontal, 6)
      HStack(spacing: 3, content: content)
        .padding(3)
        .background(.black.opacity(0.24), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
  }

  private func sizeOption(_ title: String, value: Double) -> some View {
    choice(title, selected: size == value) {
      miniSize = value
      store.send("sizeChanged", fields: ["size": value])
      optionsOpen = false
    }
  }

  private func mascotOption(_ title: String, value: String) -> some View {
    choice(title, selected: miniMascot == value) {
      miniMascot = value
      store.send("mascotChanged", fields: ["mascot": value])
    }
  }

  private func choice(_ title: String, selected: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack(spacing: 4) {
        if selected { Image(systemName: "checkmark").font(.system(size: 10, weight: .bold)) }
        Text(title).font(.system(size: 12, weight: .medium))
      }
      .lineLimit(1)
      .frame(maxWidth: .infinity, minHeight: 28)
      .background(selected ? accent.opacity(0.17) : .clear, in: RoundedRectangle(cornerRadius: 7))
      .foregroundStyle(selected ? accent : MiniPalette.ink.opacity(0.8))
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .modifier(MiniHover(radius: 7))
    .accessibilityLabel(title)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }

  private var composerHeader: some View {
    HStack(spacing: 6) {
      Image(systemName: "bubble.left")
        .foregroundStyle(accent)
      Text(state.chat ?? "New chat")
        .lineLimit(1)
        .accessibilityAddTraits(.isHeader)
      Spacer(minLength: 4)
      if state.chat != nil {
        iconButton("square.and.pencil", title: "New chat", compact: true) { navigateToChat(nil) }
          .disabled(!canNavigate)
      }
      iconButton("arrow.up.right", title: "Open chat in Omi", compact: true) { openInOmi() }
      iconButton("xmark", title: "Collapse Mini", compact: true) { collapse() }
    }
    .font(.system(size: 13, weight: .semibold))
  }

  private var composer: some View {
    VStack(alignment: .leading, spacing: 10) {
      composerHeader
      if let approval = state.approval {
        VStack(alignment: .leading, spacing: 8) {
          Label(approval.title, systemImage: "lock.shield")
            .font(.system(size: 13, weight: .semibold)).foregroundStyle(accent)
          ScrollView { Text(approval.message).font(.system(size: 12)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
            .frame(height: 70)
          HStack {
            Button("Cancel") { store.send("cancel", fields: ["approvalId": approval.id]) }
            Button(approval.action) { store.send("allow", fields: ["approvalId": approval.id]) }.tint(accent)
          }
        }
      } else if let reply = state.reply, !reply.text.isEmpty {
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Label(reply.error == true ? "Needs attention" : "Omi", systemImage: reply.error == true ? "exclamationmark.circle" : "sparkle")
              .font(.system(size: 13, weight: .semibold)).foregroundStyle(accent)
            Spacer()
            copyButton("Copy reply", text: reply.text)
            let codeBlocks = Self.codeBlocks(in: reply.text)
            if codeBlocks.count == 1, let code = codeBlocks.first {
              copyButton("Copy code", text: code)
            } else if !codeBlocks.isEmpty {
              Menu {
                ForEach(codeBlocks.indices, id: \.self) { index in
                  Button("Copy code block \(index + 1)") { copy("Copy code", text: codeBlocks[index]) }
                }
              } label: {
                Image(systemName: copiedLabel == "Copy code" ? "checkmark" : "chevron.left.forwardslash.chevron.right")
              }
              .menuStyle(.borderlessButton).fixedSize().accessibilityLabel("Copy code")
            }
          }
          HStack {
            Text(reply.prompt).font(.system(size: 11)).foregroundStyle(.white.opacity(0.66))
              .lineLimit(1).textSelection(.enabled)
            Spacer(minLength: 0)
            copyButton("Copy prompt", text: reply.prompt)
          }
          ScrollView {
            let formatted = try? AttributedString(markdown: reply.text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))
            Text(formatted ?? AttributedString(reply.text))
              .font(.system(size: 13)).lineSpacing(3)
              .textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
          }.frame(height: 112)
        }
      }
      if !attachments.isEmpty { attachmentStrip }
      composerInput
      Picker("Mode", selection: $mode) {
        ForEach(Mode.allCases, id: \.self) { option in
          Text(option.rawValue).tag(option)
        }
      }
      .pickerStyle(.segmented).labelsHidden().tint(accent)
      .disabled(!canNavigate)
      composerFooter
    }
    .padding(12)
    .miniCard()
    .padding(.horizontal, 8)
  }

  private var composerInput: some View {
    HStack(spacing: 8) {
      TextField(state.chat == nil ? "Ask Omi…" : "Write a follow-up…", text: $draft, axis: .vertical)
        .textFieldStyle(.plain).font(.system(size: 14))
        .lineLimit(1...3).focused($focused)
        .accessibilityLabel("Message Omi Mini")
        .task { @MainActor in
          await Task.yield()
          guard !Task.isCancelled, showsComposer else { return }
          focusComposer()
        }
        .simultaneousGesture(TapGesture().onEnded { focusComposer() })
        .onSubmit(sendDraft)
      if !draft.isEmpty { copyButton("Copy draft", text: draft) }
      Button(action: sendDraft) {
        Image(systemName: "arrow.up")
          .font(.system(size: 15, weight: .bold))
          .foregroundStyle(canSend ? MiniPalette.surface : MiniPalette.ink.opacity(0.5))
          .frame(width: 32, height: 32)
          .background(canSend ? accent : .white.opacity(0.09), in: Circle())
      }
      .buttonStyle(.plain)
      .keyboardShortcut(.return, modifiers: [.command])
      .accessibilityLabel("Send message")
      .help("Send message (⌘↩)")
      .disabled(!canSend)
    }
    .padding(.leading, 12).padding(.trailing, 7).padding(.vertical, 7)
    .background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous)
      .strokeBorder(focused ? accent.opacity(0.66) : .white.opacity(0.1))
      .allowsHitTesting(false))
  }

  private var composerFooter: some View {
    HStack(spacing: 8) {
      Menu {
        Button("Files and folders", systemImage: "paperclip", action: pickAttachments)
          .disabled(attachments.count >= 6)
        Button("Choose workspace", systemImage: "folder") { store.send("chooseWorkspace") }
        Divider()
        Menu("Work starters") {
          ForEach(state.tools) { tool in
            Button(tool.label) {
              mode = .code
              if draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { draft = tool.prompt }
              focused = true
            }
          }
        }
        Menu("Omi tools") {
          Button("Image generation") { openTool("images") }
          Button("Automations") { openTool("automations") }
          Button("Computer actions") { openTool("computer") }
          Button("Integrations") { openTool("integrations") }
        }
      } label: {
        Image(systemName: "plus").frame(width: 24, height: 24)
      }
      .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
      .help("Attachments and tools")
      .accessibilityLabel("Add to composer")
      .disabled(!canNavigate)
      Menu {
        ForEach(Access.allCases, id: \.self) { option in
          Button { store.send("setAccess", fields: ["access": option.rawValue]) } label: {
            if state.access == option.rawValue { Label(option.title, systemImage: "checkmark") }
            else { Text(option.title) }
          }
        }
      } label: {
        Text((Access(rawValue: state.access) ?? .ask).title)
          .font(.system(size: 11)).foregroundStyle(state.access == Access.full.rawValue ? accent : .white.opacity(0.82))
          .lineLimit(1)
      }
      .menuStyle(.borderlessButton).fixedSize()
      .help("Action approvals")
      .disabled(!canNavigate)
      Spacer(minLength: 0)
      Text(footer)
        .font(.system(size: 11)).lineLimit(2)
        .foregroundStyle(footerIsError ? accent : .white.opacity(0.68))
        .help(footer)
    }
  }

  private var attachmentStrip: some View {
    ScrollView(.horizontal) {
      HStack(spacing: 6) {
        ForEach(attachments) { item in
          HStack(spacing: 6) {
            OmiAttachmentPreview(item: item).frame(width: 29, height: 29)
            Text(item.name).font(.system(size: 11)).lineLimit(1).frame(width: 80, alignment: .leading)
            Button { attachments.removeAll { $0.id == item.id } } label: {
              Image(systemName: "xmark.circle.fill").foregroundStyle(.white.opacity(0.7))
            }
            .buttonStyle(.plain).help("Remove \(item.name)").accessibilityLabel("Remove \(item.name)")
            .disabled(pending)
          }
          .padding(6)
          .background(accent.opacity(0.1), in: RoundedRectangle(cornerRadius: 8))
          .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(accent.opacity(0.23)))
        }
      }
      .padding(.bottom, 5)
    }
    .frame(height: 47)
  }

  private var footerIsError: Bool {
    !deliveryError.isEmpty || !state.voice.error.isEmpty || !state.startupError.isEmpty
  }

  private var footer: String {
    if !deliveryError.isEmpty { return deliveryError }
    if !state.voice.error.isEmpty { return state.voice.error }
    if !state.startupError.isEmpty { return state.startupError }
    if state.voice.starting { return "Starting dictation…" }
    if state.voice.listening { return "Listening. Press stop when finished." }
    if !state.status.isEmpty { return state.status }
    if waitingFor != nil { return "Sending…" }
    if !state.ready { return "Connecting to Omi…" }
    let model = state.model == "Omi Auto" ? "Choose a model in Omi" : state.model
    return mode == .ask || state.workspace.isEmpty ? model : "\(model) · \(state.workspace)"
  }

  private static func codeBlocks(in text: String) -> [String] {
    let pattern = /(?m)^[ \t]{0,3}```[^\r\n]*\r?\n([\s\S]*?)(?:^[ \t]{0,3}```[ \t]*(?:\r?\n|$)|(?![\s\S]))/
    return text.matches(of: pattern).map { match in
      let code = match.1
      return code.last?.isNewline == true ? String(code.dropLast()) : String(code)
    }
  }

  private func copyButton(_ label: String, text: String) -> some View {
    iconButton(copiedLabel == label ? "checkmark" : "doc.on.doc", title: label, compact: true) {
      copy(label, text: text)
    }
  }

  private func copy(_ label: String, text: String) {
    let pasteboard = NSPasteboard.general
    pasteboard.clearContents()
    guard pasteboard.setString(text, forType: .string) else { return }
    copiedLabel = label
    copyResetTask?.cancel()
    copyResetTask = Task { @MainActor in
      try? await Task.sleep(for: .seconds(1.8))
      if !Task.isCancelled { copiedLabel = nil }
    }
  }

  private func iconButton(_ symbol: String, title: String, selected: Bool = false, compact: Bool = false, action: @escaping () -> Void) -> some View {
    let side: CGFloat = compact ? 26 : 34
    return Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: compact ? 12 : 15, weight: .semibold))
        .frame(width: side, height: side)
        .background(selected ? accent.opacity(0.17) : .clear, in: Circle())
        .foregroundStyle(selected ? accent : MiniPalette.ink.opacity(compact ? 0.75 : 0.96))
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .modifier(MiniHover(radius: side / 2))
    .help(title)
    .accessibilityLabel(title)
  }

  private func focusComposer() {
    guard let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }) as? OmiMiniPanel, panel.isVisible else { return }
    panel.becomesKeyOnlyIfNeeded = false
    if !panel.isKeyWindow { panel.makeKeyAndOrderFront(nil) }
    focused = true
  }

  private func showComposer() {
    optionsOpen = false
    if activeMic { store.send("stopDictation") }
    voiceOpen = false
    expanded = true
    deliveryError = ""
    if state.reply?.text.isEmpty == false { readReplyID = state.reply?.id }
    if !voiceBusy { focusComposer() }
  }

  private func navigateToChat(_ chat: String?) {
    guard canNavigate else { return }
    optionsOpen = false
    if let chat { store.send("selectChat", fields: ["chat": chat]) }
    else { store.send("newChat") }
    previewOpen = false
    showComposer()
  }

  private func pickAttachments() {
    guard canNavigate else { return }
    pickingAttachments = true
    let chat = state.chat
    OmiAttachment.pick { items in
      defer { pickingAttachments = false }
      guard state.chat == chat else { return }
      for item in items where attachments.count < 6 && !attachments.contains(item) { attachments.append(item) }
      focused = true
    }
  }

  private func openTool(_ tool: String) {
    store.send("openTool", fields: ["tool": tool])
    collapse()
    onOpen()
  }

  private func collapse() {
    if activeMic { store.send("stopDictation") }
    focused = false
    expanded = false
    voiceOpen = false
    previewOpen = false
    optionsOpen = false
    controlsPinned = false
  }

  private func openInOmi(showRunningTask: Bool = false) {
    if showRunningTask { store.send("openRunningTask") }
    else if state.chat != nil { store.send("openTask") }
    collapse()
    onOpen()
  }

  private func sendDraft() {
    guard canSend else { return }
    let id = UUID().uuidString
    waitingFor = id
    deliveryError = ""
    store.send("send", fields: ["id": id, "text": draft, "mode": mode.rawValue, "attachments": attachments.map(\.bridgeValue)])
  }
}

private struct OmiAttachmentPreview: View {
  let item: OmiAttachment
  @State private var thumbnail: CGImage?

  var body: some View {
    Group {
      if let thumbnail { Image(decorative: thumbnail, scale: 1).resizable().scaledToFill() }
      else { Image(systemName: item.kind == "folder" ? "folder" : item.kind == "image" ? "photo" : "doc") }
    }
    .frame(width: 29, height: 29)
    .clipped()
    .clipShape(RoundedRectangle(cornerRadius: 4))
    .accessibilityHidden(true)
    .task(id: item.id) {
      guard item.kind == "image" else { return }
      let url = item.url
      thumbnail = await Task.detached(priority: .utility) { OmiAttachment.thumbnail(url, size: 88) }.value
    }
  }
}
