import SwiftUI

enum OmiMascotPose: String, Decodable, Equatable {
  case idle, curious, listening, thinking, reviewing, working, approval, success, error, resting, moving, landing

  var accessibilityText: String {
    switch self {
    case .idle: "Idle"
    case .curious: "Ready to chat"
    case .listening: "Listening"
    case .thinking: "Thinking"
    case .reviewing: "Reviewing the workspace"
    case .working: "Working"
    case .approval: "Waiting for approval"
    case .success: "Task complete"
    case .error: "Needs attention"
    case .resting: "Task cancelled"
    case .moving: "Moving Mini"
    case .landing: "Settling"
    }
  }
}

/// Animates the existing Omi sprite on its original pixel grid. The small props
/// are part of the character art, so Mini can draw them without loading a video.
struct OmiMascotAnimation: View {
  let pose: OmiMascotPose
  let gaze: CGPoint?
  let dragDirection: CGFloat
  let reduceMotion: Bool

  @State private var startedAt = Date()
  private static let sprite = NSImage(named: "OmiMascot")

  var body: some View {
    TimelineView(.animation(minimumInterval: pose == .idle ? 1.0 / 10 : 1.0 / 24, paused: reduceMotion)) { context in
      let time = reduceMotion ? 0 : max(0, context.date.timeIntervalSince(startedAt))
      GeometryReader { geometry in
        let scale = min(geometry.size.width / 204, geometry.size.height / 284)
        let motion = motion(at: time)

        ZStack(alignment: .topLeading) {
          ZStack(alignment: .topLeading) {
            if let sprite = Self.sprite {
              character(sprite, scale: scale, time: time)
            }
          }
          .scaleEffect(x: motion.stretch.width, y: motion.stretch.height, anchor: .bottom)
          .rotationEffect(.degrees(motion.tilt), anchor: .bottom)
          .offset(x: (21 + motion.offset.x) * scale, y: (16 + motion.offset.y) * scale)

          Canvas { context, _ in
            drawProps(in: context, scale: scale, time: time)
          }
        }
        .frame(width: 204 * scale, height: 284 * scale)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .onChange(of: pose) { _, _ in startedAt = .now }
  }

  private func character(_ sprite: NSImage, scale: CGFloat, time: Double) -> some View {
    let walking = pose == .moving && !reduceMotion
    let stride = walking ? time * 2 * .pi / 0.37 : 0
    let step = sin(stride)
    let flicker = reduceMotion ? 0.0 : (sin(time * 12) * 1.6 + sin(time * 7) * 1.2).rounded()
    let flameLean = walking ? -dragDirection * 4 : CGFloat(flicker)
    return ZStack(alignment: .topLeading) {
      // All parts sample the app's own sprite. The flame and feet can move
      // independently while the face and torso retain their original pixels.
      piece(of: sprite, region: CGRect(x: 0, y: 77, width: 162, height: 143), scale: scale)
      piece(of: sprite, region: CGRect(x: 0, y: 0, width: 162, height: 84), scale: scale)
        .rotationEffect(.degrees(Double(flameLean)), anchor: .bottom)
        .offset(y: -flicker * scale)
      piece(of: sprite, region: CGRect(x: 0, y: 216, width: 81, height: 33), scale: scale)
        .offset(x: (step * 5).rounded() * scale, y: -max(0, step * 8).rounded() * scale)
      piece(of: sprite, region: CGRect(x: 81, y: 216, width: 81, height: 33), scale: scale)
        .offset(x: (-step * 5).rounded() * scale, y: -max(0, -step * 8).rounded() * scale)

      Canvas { context, _ in
        drawExpression(in: context, scale: scale, time: time)
      }
      .frame(width: 162 * scale, height: 249 * scale)
    }
    .frame(width: 162 * scale, height: 249 * scale, alignment: .topLeading)
  }

  private func piece(of sprite: NSImage, region: CGRect, scale: CGFloat) -> some View {
    Image(nsImage: sprite).resizable().interpolation(.none)
      .frame(width: 162 * scale, height: 249 * scale)
      .offset(x: -region.minX * scale, y: -region.minY * scale)
      .frame(width: region.width * scale, height: region.height * scale, alignment: .topLeading)
      .clipped()
      .offset(x: region.minX * scale, y: region.minY * scale)
  }

  private func motion(at time: Double) -> (offset: CGPoint, tilt: Double, stretch: CGSize) {
    let neutral = (CGPoint.zero, 0.0, CGSize(width: 1, height: 1))
    guard !reduceMotion else { return neutral }
    let focus = min(max(gaze?.x ?? 0, -0.5), 0.5) * 2
    let lift = min(max(gaze?.y ?? 0, -0.5), 0.5) * 2
    let breath = sin(time * 2.5)

    switch pose {
    case .idle:
      return (CGPoint(x: 0, y: breath * 2), 0, CGSize(width: 1, height: 1 + breath * 0.009))
    case .curious:
      return (CGPoint(x: focus * 4, y: lift * 2), Double(focus * 7), neutral.2)
    case .listening:
      return (CGPoint(x: 0, y: -2 + breath * 3), 3 + sin(time * 4) * 2, neutral.2)
    case .thinking:
      return (CGPoint(x: sin(time * 2) * 3, y: breath * 2), sin(time * 2) * 4, neutral.2)
    case .reviewing:
      return (CGPoint(x: sin(time * 2.7) * 4, y: 5 + breath * 2), sin(time * 2.7) * 3, neutral.2)
    case .working:
      return (CGPoint(x: 0, y: 17 + sin(time * 10) * 3), sin(time * 6) * 1.6, CGSize(width: 1.02, height: 0.94))
    case .approval:
      return (CGPoint(x: 0, y: sin(time * 2) * 2), -4, neutral.2)
    case .success:
      let bounce = max(0, sin(time * 9)) * 16 * exp(-time * 0.95)
      return (CGPoint(x: 0, y: -bounce), sin(time * 9) * 5 * exp(-time), neutral.2)
    case .error:
      return (CGPoint(x: sin(time * 24) * 8 * exp(-time * 2.7), y: 4), -3, CGSize(width: 1.02, height: 0.98))
    case .resting:
      return (CGPoint(x: 0, y: 5 + breath), 0, CGSize(width: 1.02, height: 0.97))
    case .moving:
      let step = abs(sin(time * 2 * .pi / 0.37))
      return (CGPoint(x: dragDirection * 4, y: -step * 8), Double(dragDirection * 9) + sin(time * 17) * 2, CGSize(width: 0.95, height: 1.02))
    case .landing:
      let settle = max(0, 1 - time / 0.3)
      return (CGPoint(x: 0, y: sin(time * 22) * 5 * settle), 0, CGSize(width: 1 + settle * 0.05, height: 1 - settle * 0.06))
    }
  }

  private let face = Color(red: 0.973, green: 0.855, blue: 0.655)
  private let ink = Color(red: 0.16, green: 0.065, blue: 0.066)
  private let gold = Color(red: 1, green: 0.72, blue: 0.32)
  private let bright = Color(red: 1, green: 0.90, blue: 0.68)
  private let blue = Color(red: 0.45, green: 0.80, blue: 1)

  private func drawExpression(in context: GraphicsContext, scale: CGFloat, time: Double) {
    let blink = !reduceMotion && time.truncatingRemainder(dividingBy: 4.6) > 4.43
    let delighted = pose == .working && time.truncatingRemainder(dividingBy: 4.4) > 3.15
    let focused = pose == .working && time.truncatingRemainder(dividingBy: 4.4) < 0.86
    let smile = pose == .success || delighted
    let resting = pose == .resting || pose == .error || focused
    let following = pose == .moving || (pose == .curious && gaze != nil)
    guard blink || smile || resting || following else { return }

    let lookX = pose == .moving ? dragDirection * 5 : following ? (gaze?.x ?? 0) * 8 : 0
    let lookY = following ? (gaze?.y ?? 0) * 8 : 0

    for eyeX: CGFloat in [54, 113] {
      pixel(context, scale, face, eyeX - 4, 121, 25, 30)
      if smile && !blink {
        pixel(context, scale, ink, eyeX + 3, 131, 11, 3)
        pixel(context, scale, ink, eyeX, 134, 4, 6)
        pixel(context, scale, ink, eyeX + 14, 134, 4, 6)
      } else if following && !blink {
        pixel(context, scale, ink, eyeX + lookX + 1, 127 + lookY, 14, 20)
        pixel(context, scale, bright.opacity(0.65), eyeX + lookX + 9, 130 + lookY, 3, 4)
      } else {
        pixel(context, scale, ink, eyeX + 1, 138, 16, 4)
      }
    }
    if smile {
      pixel(context, scale, face, 82, 150, 22, 13)
      pixel(context, scale, ink, 84, 151, 18, 6)
      pixel(context, scale, ink, 88, 157, 10, 3)
      pixel(context, scale, .orange, 89, 157, 8, 2)
    } else if pose == .error {
      pixel(context, scale, face, 82, 150, 22, 12)
      pixel(context, scale, ink, 88, 152, 11, 3)
      pixel(context, scale, ink, 84, 155, 5, 3)
      pixel(context, scale, ink, 98, 155, 5, 3)
    }
  }

  private func drawProps(in context: GraphicsContext, scale: CGFloat, time: Double) {
    switch pose {
    case .working:
      // Draw a little desk and laptop in front of Omi while a task is active.
      pixel(context, scale, ink, 43, 237, 125, 29)
      pixel(context, scale, Color(red: 0.64, green: 0.34, blue: 0.15), 47, 246, 117, 17)
      pixel(context, scale, gold, 41, 236, 129, 7)
      pixel(context, scale, ink, 94, 224, 63, 10)
      polygon(context, scale, ink, [CGPoint(x: 103, y: 195), CGPoint(x: 163, y: 195), CGPoint(x: 154, y: 231), CGPoint(x: 94, y: 231)])
      polygon(context, scale, Color(red: 0.34, green: 0.30, blue: 0.30), [CGPoint(x: 107, y: 199), CGPoint(x: 158, y: 199), CGPoint(x: 150, y: 227), CGPoint(x: 99, y: 227)])
      for index in 0..<3 {
        let lit = reduceMotion || Int(time * 8) % 3 == index
        pixel(context, scale, lit ? bright : gold.opacity(0.34), CGFloat(116 + 9 * index), 212, 4, 4)
      }
      let keystroke = reduceMotion ? 0 : CGFloat(Int(time * 12) % 2) * 3
      pixel(context, scale, ink, 70, 219 + keystroke, 24, 12)
      pixel(context, scale, bright, 74, 221 + keystroke, 16, 7)
      pixel(context, scale, ink, 85, 226 - keystroke, 17, 8)
      pixel(context, scale, gold, 89, 227 - keystroke, 12, 5)
      if !reduceMotion && time.truncatingRemainder(dividingBy: 4.4) < 0.86 {
        let drop = CGFloat(time.truncatingRemainder(dividingBy: 4.4)) * 14
        pixel(context, scale, blue, 166, 145 + drop, 4, 11)
        pixel(context, scale, blue, 163, 151 + drop, 10, 5)
      }
      if time.truncatingRemainder(dividingBy: 4.4) > 3.65 {
        let waveY = 195 + CGFloat(sin(time * 14) * 6)
        pixel(context, scale, ink, 35, waveY, 20, 14)
        pixel(context, scale, bright, 39, waveY + 2, 13, 10)
        pixel(context, scale, gold, 47, waveY + 10, 12, 14)
      }
    case .thinking:
      for index in 0..<3 {
        let lit = reduceMotion || Int(time * 4) % 3 == index
        pixel(context, scale, lit ? gold : gold.opacity(0.34), CGFloat(146 + 12 * index), CGFloat(83 - index * 5), 6, 6)
      }
    case .reviewing:
      let x = CGFloat(139 + sin(time * 3) * 8)
      pixel(context, scale, ink, x, 186, 39, 47)
      pixel(context, scale, bright, x + 3, 189, 33, 41)
      pixel(context, scale, gold, x + 12, 183, 15, 9)
      for y: CGFloat in [199, 207, 215] { pixel(context, scale, ink.opacity(0.62), x + 9, y, 20, 2) }
    case .listening:
      for index in 0..<5 {
        let height = reduceMotion ? CGFloat(8 + 3 * (2 - abs(2 - index))) : CGFloat(5 + abs(sin(time * 9 + Double(index))) * 18)
        pixel(context, scale, blue, CGFloat(156 + index * 7), 147 - height / 2, 3, height)
      }
    case .approval:
      sparkle(context, scale, bright, x: 164, y: 84 + CGFloat(sin(time * 3) * 3))
    case .success:
      sparkle(context, scale, bright, x: 31, y: 96 - CGFloat(sin(time * 4) * 5))
      sparkle(context, scale, gold, x: 174, y: 129 + CGFloat(sin(time * 4) * 5))
    case .error:
      pixel(context, scale, blue, 169, 130 + CGFloat(sin(time * 3) * 2), 5, 11)
      pixel(context, scale, blue, 166, 137, 10, 5)
    case .moving:
      pixel(context, scale, gold.opacity(0.55), 24, 209, 16, 2)
      pixel(context, scale, gold.opacity(0.4), 169, 219, 14, 2)
    case .idle, .curious, .resting, .landing:
      break
    }
  }

  private func sparkle(_ context: GraphicsContext, _ scale: CGFloat, _ color: Color, x: CGFloat, y: CGFloat) {
    pixel(context, scale, color, x - 2, y - 7, 4, 14)
    pixel(context, scale, color, x - 7, y - 2, 14, 4)
  }

  private func pixel(_ context: GraphicsContext, _ scale: CGFloat, _ color: Color, _ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat) {
    context.fill(Path(CGRect(x: x * scale, y: y * scale, width: width * scale, height: height * scale)), with: .color(color))
  }

  private func polygon(_ context: GraphicsContext, _ scale: CGFloat, _ color: Color, _ points: [CGPoint]) {
    var path = Path()
    path.addLines(points.map { CGPoint(x: $0.x * scale, y: $0.y * scale) })
    path.closeSubpath()
    context.fill(path, with: .color(color))
  }
}

/// Khushi's ChatGPT Pets v2 atlas. Keeping the original Omi view above lets
/// Mini offer both mascots without changing the existing default.
struct KhushiMascotAnimation: View {
  let pose: OmiMascotPose
  let gaze: CGPoint?
  let dragDirection: CGFloat
  let reduceMotion: Bool

  @State private var startedAt = Date()
  private static let atlas = NSImage(named: "KhushiSpritesheet")
  private let cellWidth: CGFloat = 192
  private let cellHeight: CGFloat = 208

  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0 / 10, paused: reduceMotion)) { context in
      let time = reduceMotion ? 0 : max(0, context.date.timeIntervalSince(startedAt))
      let frame = frame(at: time)
      GeometryReader { geometry in
        let scale = min(geometry.size.width / cellWidth, geometry.size.height / cellHeight)
        let width = cellWidth * scale
        let height = cellHeight * scale
        Group {
          if let atlas = Self.atlas {
            Image(nsImage: atlas)
              .resizable()
              .interpolation(.high)
              .frame(width: cellWidth * 8 * scale, height: cellHeight * 11 * scale, alignment: .topLeading)
              .offset(x: -CGFloat(frame.column) * width, y: -CGFloat(frame.row) * height)
              .frame(width: width, height: height, alignment: .topLeading)
              .clipped()
          } else {
            Image(systemName: "heart.fill")
              .resizable()
              .scaledToFit()
              .foregroundStyle(.pink)
              .frame(width: width * 0.55, height: height * 0.55)
              .frame(width: width, height: height)
          }
        }
        .frame(width: width, height: height)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .onChange(of: pose) { _, _ in startedAt = .now }
  }

  private func frame(at time: Double) -> (row: Int, column: Int) {
    func loop(_ count: Int, fps: Double) -> Int {
      reduceMotion ? 0 : Int(time * fps) % count
    }

    switch pose {
    case .idle:
      return (0, loop(6, fps: 7))
    case .curious, .listening:
      return lookFrame()
    case .thinking:
      return (6, loop(6, fps: 5))
    case .reviewing:
      return (8, loop(6, fps: 6))
    case .working:
      return (7, loop(6, fps: 8))
    case .approval:
      return (3, loop(4, fps: 5))
    case .success:
      return (4, loop(5, fps: 5))
    case .error, .resting:
      return (5, loop(8, fps: 5))
    case .moving:
      return (dragDirection < 0 ? 2 : 1, loop(8, fps: 14))
    case .landing:
      return (4, reduceMotion ? 4 : 3)
    }
  }

  private func lookFrame() -> (row: Int, column: Int) {
    guard let gaze, abs(gaze.x) + abs(gaze.y) > 0.08 else { return (0, 0) }
    let angle = atan2(Double(gaze.x), -Double(gaze.y))
    let turn = 2 * Double.pi
    let clockwise = (angle + turn).truncatingRemainder(dividingBy: turn)
    let index = Int((clockwise / (turn / 16)).rounded()) % 16
    return (9 + index / 8, index % 8)
  }
}

/// All three 724-point cells share a palm line at y = 490.
struct KhushiSeated: View {
  static let palmOffset: CGFloat = 490.0 / 724 - 0.5
  let reduceMotion: Bool
  @State private var direction = 0

  var body: some View {
    GeometryReader { proxy in
      let side = proxy.size.width
      Image("KhushiSeated").resizable().interpolation(.high)
        .frame(width: side * 3, height: side)
        .offset(x: -side * CGFloat(direction + 1) + CGFloat(direction) * 0.012 * side)
        .frame(width: side, height: side, alignment: .leading)
        .clipped()
    }
    .task(id: reduceMotion) {
      direction = 0
      guard !reduceMotion else { return }
      while !Task.isCancelled {
        for (next, delay) in [(-1, 1400), (0, 1900), (1, 650), (0, 2100)] {
          do { try await Task.sleep(for: .milliseconds(delay)) } catch { return }
          direction = next
        }
      }
    }
  }
}
