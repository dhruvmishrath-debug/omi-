import SwiftUI

extension Notification.Name {
  static let omiMiniCommand = Notification.Name("OmiMiniCommand")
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

struct OmiDesktopBuddy: View {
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
  @State private var dragStart: CGPoint?
  @State private var lastDragPoint: CGPoint?
  @State private var dragDirection: CGFloat = 0
  @State private var dragEndedAt: Date?
  @State private var gaze: CGPoint?
  @State private var reaction: OmiMiniState.Outcome?

  private let accent = Color(red: 1, green: 0.68, blue: 0.39)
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
    if optionsOpen { return 272 }
    return showsVoice ? 278 : expanded ? 410 : showActivity ? 346 : max(154, size)
  }
  private var height: CGFloat {
    let top = size * 0.72 + 54
    if optionsOpen { return top + 334 }
    if showsVoice { return top + (state.voice.error.isEmpty ? 76 : 112) }
    if expanded { return top + (state.approval != nil ? 265 : state.reply?.text.isEmpty == false ? 322 : 154) + (attachments.isEmpty ? 0 : 56) }
    return top + (showActivity ? 68 : 0)
  }

  var body: some View {
    VStack(spacing: 7) {
      mascot
      Group {
        if showControls { toolbar }
        else { compactHandle }
      }
      .frame(height: 42)
      if optionsOpen {
        miniOptions
      } else if showsVoice {
        voicePanel
      } else if showsComposer {
        composer
      } else if showActivity {
        activityPreview
      }
      Spacer(minLength: 0)
    }
    .padding(.top, 4)
    .frame(width: width, height: height, alignment: .top)
    .contentShape(Rectangle())
    .onHover { hovering = $0 }
    .foregroundStyle(.white)
    .preferredColorScheme(.dark)
    .onAppear { store.voiceDraft = draft }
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
    .task(id: showsComposer) {
      if showsComposer { focused = true }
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
        .fill(.white.opacity(0.15))
        .overlay(Capsule().strokeBorder(.white.opacity(0.22)))
        .frame(width: 26, height: 6)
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
      .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 19))
      .overlay(RoundedRectangle(cornerRadius: 19).strokeBorder(.white.opacity(0.16)))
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

  private var mascot: some View {
    Group {
      if miniMascot == "khushi" {
        KhushiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
      } else {
        OmiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
      }
    }
    .frame(width: size * 0.72, height: size * 0.72)
    .contentShape(Rectangle())
    .onContinuousHover { phase in
      switch phase {
      case .active(let location):
        let extent = size * 0.72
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
          dragStart = window.frame.origin
        }
        if let dragStart {
          // SwiftUI drag translation grows down; NSWindow's origin grows up.
          window.setFrameOrigin(CGPoint(x: dragStart.x + value.translation.width,
                                        y: dragStart.y - value.translation.height))
        }
      }
      .onEnded { _ in
        if dragStart != nil { dragEndedAt = .now }
        dragStart = nil
        lastDragPoint = nil
        dragDirection = 0
      })
    .help("Click to chat with Omi. Drag to move Mini.")
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(miniMascot == "khushi" ? "Khushi mascot" : "Omi mascot")
    .accessibilityValue(mascotPose.accessibilityText)
    .accessibilityAddTraits(.isButton)
    .accessibilityAction { showComposer() }
  }

  private var toolbar: some View {
    HStack(spacing: 3) {
      iconButton("square.and.pencil", title: showsComposer ? "Collapse Mini" : "Compose in Mini", selected: showsComposer) {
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
    .background(.thinMaterial, in: Capsule())
    .overlay(Capsule().strokeBorder(.white.opacity(0.19)))
    .shadow(color: .black.opacity(0.25), radius: 8, y: 3)
  }

  private var voicePanel: some View {
    let status = state.voice.starting ? "Starting microphone…"
      : state.voice.listening ? "Listening…"
      : state.voice.finishing ? "Finishing transcription…"
      : state.voice.error.isEmpty ? "Microphone off" : "Dictation unavailable"
    let detail = !state.voice.error.isEmpty ? state.voice.error
      : state.voice.listening ? (state.voice.holdToTalk ? "Release Fn to stop" : "Click stop when finished")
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
        Text("Mascot")
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(.secondary)
          .padding(.horizontal, 8)
          .padding(.bottom, 2)
        HStack(spacing: 4) {
          mascotOption("Omi", value: "omi")
          mascotOption("Khushi", value: "khushi")
        }
        .padding(3)
        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 8))
        Divider().padding(.vertical, 3)
        Text("Mini size")
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(.secondary)
          .padding(.horizontal, 8)
          .padding(.bottom, 2)
        HStack(spacing: 4) {
          sizeOption("Small", value: 125)
          sizeOption("Medium", value: 150)
          sizeOption("Large", value: 190)
        }
        .padding(3)
        .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 8))
        Divider().padding(.vertical, 3)
        optionRow(controlsPinned ? "Unpin controls" : "Pin controls", icon: controlsPinned ? "pin.slash" : "pin") {
          controlsPinned.toggle()
          optionsOpen = false
        }
        optionRow("Hide Mini", icon: "eye.slash") {
          collapse()
          NSApp.windows.first(where: { $0.title == "Omi mini" })?.orderOut(nil)
        }
      }
    }
    .padding(10)
    .frame(width: 248)
    .background(Color(red: 0.14, green: 0.13, blue: 0.13), in: RoundedRectangle(cornerRadius: 14))
    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(.white.opacity(0.17)))
  }

  private func optionRow(_ title: String, icon: String, trailingIcon: String? = nil, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack(spacing: 8) {
        Image(systemName: icon).frame(width: 17)
        Text(title).lineLimit(1)
        Spacer(minLength: 2)
        if let trailingIcon { Image(systemName: trailingIcon).font(.system(size: 10)) }
      }
      .frame(height: 30)
      .padding(.horizontal, 8)
      .contentShape(Rectangle())
    }
    .buttonStyle(.borderless)
  }

  private func sizeOption(_ title: String, value: Double) -> some View {
    let selected = size == value
    return Button {
      optionsOpen = false
      miniSize = value
    } label: {
      Text(title)
        .font(.system(size: 12, weight: selected ? .semibold : .regular))
        .lineLimit(1)
        .frame(maxWidth: .infinity, minHeight: 28)
        .background(selected ? accent.opacity(0.22) : .clear, in: RoundedRectangle(cornerRadius: 6))
        .foregroundStyle(selected ? accent : .white)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }

  private func mascotOption(_ title: String, value: String) -> some View {
    let selected = miniMascot == value
    return Button {
      miniMascot = value
    } label: {
      Text(title)
        .font(.system(size: 12, weight: selected ? .semibold : .regular))
        .lineLimit(1)
        .frame(maxWidth: .infinity, minHeight: 28)
        .background(selected ? accent.opacity(0.22) : .clear, in: RoundedRectangle(cornerRadius: 6))
        .foregroundStyle(selected ? accent : .white)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }

  private var composer: some View {
    VStack(alignment: .leading, spacing: 9) {
      HStack {
        Text(state.chat ?? "New chat")
          .font(.system(size: 12, weight: .semibold))
          .lineLimit(1)
          .accessibilityAddTraits(.isHeader)
        Spacer(minLength: 6)
        if state.chat != nil {
          Button { navigateToChat(nil) } label: {
            Label("New chat", systemImage: "plus")
          }
          .buttonStyle(.plain)
          .foregroundStyle(accent)
          .font(.system(size: 12, weight: .semibold))
          .disabled(!canNavigate)
        }
      }
      .frame(minHeight: 23)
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
            iconButton("arrow.up.right.square", title: "Open chat in Omi") { openInOmi() }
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
              .font(.system(size: 13)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
          }.frame(height: 117)
        }
      }
      if !attachments.isEmpty { attachmentStrip }
      HStack(spacing: 8) {
        TextField(state.chat == nil ? "Ask Omi…" : "Write a follow-up…", text: $draft, axis: .vertical)
          .textFieldStyle(.plain).font(.system(size: 14))
          .lineLimit(1...2).focused($focused)
          .accessibilityLabel("Message Omi Mini")
          .onSubmit(sendDraft)
        if !draft.isEmpty { copyButton("Copy draft", text: draft) }
        iconButton("arrow.up", title: "Send message", selected: canSend, action: sendDraft)
          .keyboardShortcut(.return, modifiers: [.command])
          .disabled(!canSend)
      }
      .padding(.horizontal, 6).padding(.vertical, 3)
      .background(.white.opacity(0.085), in: RoundedRectangle(cornerRadius: 12))
      HStack(spacing: 8) {
        Menu {
          Button("Files and folders", systemImage: "paperclip", action: pickAttachments)
            .disabled(attachments.count >= 6)
          Button("Choose workspace", systemImage: "folder") { store.send("chooseWorkspace") }
          Divider()
          ForEach(Mode.allCases, id: \.self) { option in
            Button { mode = option } label: {
              if mode == option { Label(option.rawValue, systemImage: "checkmark") }
              else { Text(option.rawValue) }
            }
          }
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
          Image(systemName: "plus").font(.system(size: 15, weight: .semibold))
            .foregroundStyle(mode == .ask ? .white : accent).frame(width: 24, height: 24)
        }
        .menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize()
        .help("Add to composer · \(mode.rawValue) mode")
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
    .padding(12)
    .background(.black.opacity(0.84), in: RoundedRectangle(cornerRadius: 17))
    .overlay(RoundedRectangle(cornerRadius: 17).strokeBorder(.white.opacity(0.18)))
    .padding(.horizontal, 8)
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
    iconButton(copiedLabel == label ? "checkmark" : "document.on.document", title: label) {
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

  private func iconButton(_ symbol: String, title: String, selected: Bool = false, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Image(systemName: symbol).font(.system(size: 15, weight: .semibold))
        .frame(width: 34, height: 34)
        .background(selected ? accent.opacity(0.24) : .clear, in: RoundedRectangle(cornerRadius: 10))
        .foregroundStyle(selected ? accent : .white)
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain).help(title).accessibilityLabel(title)
  }

  private func showComposer() {
    if activeMic { store.send("stopDictation") }
    voiceOpen = false
    expanded = true
    deliveryError = ""
    if state.reply?.text.isEmpty == false { readReplyID = state.reply?.id }
    if !voiceBusy { focused = true }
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
