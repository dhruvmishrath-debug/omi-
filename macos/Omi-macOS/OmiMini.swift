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
  var typing: Bool?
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
  let contact: CGFloat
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
    return Self.fit(x: x, edge: frame.maxY, top: top, side: side, contact: contact)
  }

  static func fit(x: CGFloat, edge: CGFloat, top: CGFloat, side: CGFloat, contact: CGFloat = KhushiSeated.palmOffset) -> (center: CGPoint, extent: CGFloat) {
    let handLine = top - edge < 48 ? min(edge, top) - 52 : edge
    let extent = min(side, (top - handLine - 1) / (0.5 + contact))
    return (CGPoint(x: x, y: handLine + extent * contact), extent)
  }

  static func match(_ point: CGPoint, side: CGFloat, pet: String, below panel: NSWindow) -> Self? {
    for (id, frame) in windows(below: panel) where point.x >= frame.minX && point.x <= frame.maxX {
      // Feet, tyres and seated hands meet the window at different heights.
      let contact: CGFloat = pet == "omi" ? 0.45 : pet == "lightning" ? 0.24 : KhushiSeated.palmOffset
      let candidate = Self(id: id, fraction: (point.x - frame.minX) / frame.width, contact: contact, frame: frame)
      let y = candidate.layout(side: side).center.y
      if abs(point.y - y) <= 34 || (point.y < y && frame.maxY - point.y <= side / 2 + 16) { return candidate }
      if frame.contains(point) { break }
    }
    return nil
  }
}

// A non-destructive silhouette in the original 304 x 166 reference coordinates.
@MainActor enum DashArt {
  static let image: NSImage? = {
    guard let source = NSImage(named: "lightning") else { return nil }
    return NSImage(size: NSSize(width: 304, height: 166), flipped: true) { rect in
      let outline = NSBezierPath()
      let points: [(Int,Int)] = [
        (34,108),(36,92),(43,78),(54,65),(68,60),(112,54),(128,24),(139,15),
        (176,7),(212,3),(229,5),(239,10),(257,14),(285,8),(291,10),(297,28),
        (300,52),(297,117),(292,132),(275,133),(268,129),(264,118),(256,139),
        (245,151),(228,157),(205,155),(190,146),(107,146),(86,151),(60,148),
        (49,143),(40,132),(35,118)]
      for (i, point) in points.enumerated() {
        let p = NSPoint(x: point.0, y: point.1)
        if i == 0 { outline.move(to: p) } else { outline.line(to: p) }
      }
      outline.close()
      outline.addClip()
      source.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1, respectFlipped: true, hints: nil)
      return true
    }
  }()
}

struct MiniWalk {
  static let halfSteps = 72
  static let tickMilliseconds = 42
  static let hoverCooldown = 2.5
  static let jumpSeconds = 0.32
  // Smooth acceleration, with the same return path and no accumulated drift.
  static func offset(step: Int, span: CGFloat) -> CGFloat {
    span * (1 - cos(.pi * CGFloat(min(2 * halfSteps, max(0, step))) / CGFloat(halfSteps))) / 2
  }

  static func span(x: CGFloat, bounds: CGRect, inset: CGFloat, right: Bool) -> CGFloat {
    let leftSpace = max(0, x - bounds.minX - inset)
    let rightSpace = max(0, bounds.maxX - x - inset)
    let goRight = right ? rightSpace >= 72 || rightSpace >= leftSpace : leftSpace < 72 && rightSpace > leftSpace
    return goRight ? min(88, rightSpace) : -min(88, leftSpace)
  }
}

// Keep the last deliberate direction until release, even during a pointer pause.
struct MiniStride {
  var turnPoint: CGFloat?
  var facing: CGFloat = 0
  mutating func track(_ point: CGPoint) {
    let edge = turnPoint ?? point.x
    if turnPoint == nil { turnPoint = point.x }
    if abs(point.x - edge) >= (facing == 0 ? 3 : 7) {
      facing = point.x < edge ? -1 : 1
      turnPoint = point.x
    } else if (point.x - edge) * facing > 0 {
      turnPoint = point.x
    }
  }
}

struct MiniMotion {
  let step: Double
  let lift: Double
  let laptop: Bool
  init(distance: Double, moving: Bool, working: Bool, jumping: Bool, reduced: Bool) {
    step = moving && !reduced ? sin(distance / 12) : 0
    lift = reduced ? 0 : jumping ? 6 : abs(step) * 2
    laptop = working && !moving
  }
}

struct PetFrame {
  var tilt = 0.0, lift = 0.0, stretch = 1.0, drift = 0.0
  var symbol: String?
  init(id: String, pose: OmiMascotPose, seconds: Double, look: Double, reduced: Bool) {
    let car = id == "lightning"
    let tempo = 1.6 + Double(id.utf8.reduce(0) { $0 + Int($1) } % 9) * 0.09
    let wave = sin(seconds * tempo)
    let beat = sin(seconds * 3.4)
    switch pose {
    case .idle: stretch += wave * 0.014
    case .curious: tilt = look * 10; drift = look * 5
    case .listening: symbol = "waveform"; tilt = -5 + wave * 2; stretch += beat * 0.02
    case .thinking: tilt = -3 + wave * 3; lift = 1 + wave
    case .reviewing: symbol = "magnifyingglass"; drift = wave * 3; tilt = wave * 3
    case .working: tilt = beat * 1.7; stretch += beat * 0.018
    case .approval: symbol = "questionmark.bubble.fill"; tilt = 5 + wave * 2
    case .success: symbol = "sparkles"; lift = max(0, sin(min(1, seconds / 1.05) * .pi)) * 5; tilt = wave * 2
    case .error: symbol = "exclamationmark.circle.fill"; drift = sin(seconds * 13) * 2
    case .resting: symbol = "zzz"; stretch = 0.96 + wave * 0.012
    case .moving: if car { symbol = "wind" }
    case .landing: stretch = 0.94; tilt = -2
    }
    if car { tilt *= 0.48; drift *= 1.25 }
    if reduced { tilt = 0; lift = 0; drift = 0; stretch = 1 }
  }
}

// Hand-aligned cells use the atlas preview coordinates. The drawings vary in
// height, so a uniform third would cut through hair or the next pair of shoes.
struct PetCell {
  static let ids = ["mitsuri","itachi","madara","naruto","jinwoo","nezuko","hinata","yor","anya","gojo"]
  let sheet: String
  let rect: CGRect
  let canvas: CGSize
  let row: Int
  init?(id: String, pose: OmiMascotPose, seconds: Double, distance: Double,
        seated: Bool, jumping: Bool, reduced: Bool) {
    guard let i = Self.ids.firstIndex(of: id) else { return nil }
    let column = i % 5
    let second = i >= 5
    let suffix = second ? "5" : "0"
    if pose == .moving && !reduced {
      sheet = "run" + suffix
      // Begin with the passing foot. Cycle slowly without skipping poses on fast drags.
      row = (1 + Int(max(0, seconds) * 5)) % 4
      canvas = CGSize(width: 500, height: 500)
    } else if !reduced && (jumping || (pose == .success && seconds < 1.05)) {
      sheet = "walk" + suffix
      row = 2
      canvas = CGSize(width: 510, height: 510)
    } else if pose == .working || pose == .reviewing || seated || pose == .resting {
      sheet = "seat" + suffix
      let cycle = seconds.truncatingRemainder(dividingBy: 3.6 + Double(column) * 0.18)
      row = pose == .working || pose == .reviewing ? 2 : (!reduced && cycle > 2.7 && cycle < 3.15 ? 1 : 0)
      canvas = CGSize(width: 620, height: 372)
    } else {
      sheet = "stand" + suffix
      let blink = seconds.truncatingRemainder(dividingBy: 3.8 + Double(column) * 0.23)
      row = pose == .thinking || pose == .approval ? 2 : (!reduced && blink > 2.4 && blink < 2.57 ? 1 : 0)
      canvas = CGSize(width: 500, height: 333)
    }
    let xs: [CGFloat]
    let ys: [CGFloat]
    switch sheet {
    case "stand0":
      xs = [39,119,205,291,371,464]
      ys = [0,112,219,333]
    case "stand5":
      xs = [19,118,205,292,388,476]
      ys = [0,112,221,333]
    case "run0":
      xs = [3,108,202,300,392,499]
      ys = [0,130,251,367,498]
    case "run5":
      xs = [5,111,202,306,390,499]
      ys = [0,125,252,369,498]
    case "walk0":
      xs = [12,107,201,303,390,502]
      ys = [0, [176,175,174,174,175][column],343,507]
    case "walk5":
      xs = [8,115,209,303,397,504]
      ys = [0,184,347,506]
    case "seat0":
      xs = [24,137,252,368,483,600]
      ys = [0,134,253,372]
    default:
      xs = [26,140,253,370,476,594]
      ys = [0,136,260,372]
    }
    rect = CGRect(x: xs[column], y: ys[row], width: xs[column+1]-xs[column], height: ys[row+1]-ys[row])
  }
}

private struct PetDrawing: View {
  let cell: PetCell
  var body: some View {
    GeometryReader { proxy in
      let box = cell.rect
      let scale = min(proxy.size.width / box.width, proxy.size.height / box.height)
      Image(cell.sheet).resizable().interpolation(.high)
        .frame(width: cell.canvas.width * scale, height: cell.canvas.height * scale)
        .offset(x: -box.minX * scale, y: -box.minY * scale)
        .frame(width: box.width * scale, height: box.height * scale, alignment: .topLeading)
        .clipped()
        .frame(width: proxy.size.width, height: proxy.size.height)
    }
  }
}

private struct DashWheels: View {
  let travel: Double
  var rearOnly = false
  var body: some View {
    Canvas { context, size in
      context.scaleBy(x: size.width / 304, y: size.height / 166)
      for (x,y,r) in [(240.0,111.0,21.0),(288.0,97.0,15.0)] {
        if rearOnly && x < 270 { continue }
        var wheel = context
        wheel.translateBy(x: x, y: y)
        wheel.scaleBy(x: 0.47, y: 1)
        wheel.rotate(by: .radians(travel / r))
        for _ in 0..<5 {
          wheel.fill(Path(ellipseIn: CGRect(x: -3, y: -r, width: 6, height: r * 0.55)), with: .color(.black.opacity(0.8)))
          wheel.rotate(by: .degrees(72))
        }
      }
    }
  }
}

struct DashRun {
  enum Stage { case parked, burnout, driving, drift, rolling }
  let stage: Stage
  var front = 0.0, smoke = 0.0, wheel = 0.0, x = 0.0, rise = 0.0, yaw = 0.0
  init(pose: OmiMascotPose, typing: Bool, t: Double, travel: Double, reduced: Bool) {
    if pose == .moving { stage = .rolling }
    else if typing { stage = .burnout }
    else if pose == .working || pose == .thinking || pose == .reviewing { stage = .driving }
    else if pose == .success { stage = .drift }
    else { stage = .parked }
    if reduced { front = stage == .drift ? 1 : 0; return }
    switch stage {
    case .burnout:
      wheel = -t * 230; smoke = min(1, t * 6); rise = sin(t * 18) * 0.6
    case .driving:
      wheel = -t * 164
      x = -17 * (1 - exp(-t * 5)) + 2 * sin(t * 3)
      rise = sin(t * 8) * 0.9
      smoke = max(0, 1 - t * 2.5)
    case .rolling: wheel = travel; rise = sin(travel / 8)
    case .drift:
      let p = min(1, max(0, t / 1.26))
      let turn = min(1, max(0, (p - 0.25) / 0.54))
      front = turn * turn * (3 - 2 * turn)
      yaw = -sin(p * .pi) * 34
      x = -16 * (1 - p) - 12 * sin(p * 2 * .pi)
      smoke = sin(p * .pi)
      wheel = -p * 132
      rise = max(0, sin(p * 2 * .pi)) * 4
    case .parked: break
    }
  }
}

// Front pose drawn in the same 304 x 166 coordinate space as the side artwork.
private struct DashFront: View {
  var body: some View {
    Canvas { c, size in
      c.scaleBy(x: size.width / 304, y: size.height / 166)
      func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ radius: Double) -> Path {
        Path(roundedRect: CGRect(x:x,y:y,width:w,height:h), cornerRadius:radius)
      }
      for x in [41.0, 225.0] { c.fill(box(x,78,38,81,14),with:.color(.black)) }
      let paint = GraphicsContext.Shading.linearGradient(Gradient(colors:[.red, Color(red:0.97,green:0.13,blue:0.10), Color(red:0.56,green:0.015,blue:0.02)]), startPoint:CGPoint(x:150,y:68),endPoint:CGPoint(x:150,y:146))
      c.fill(box(69,5,166,116,51),with:paint)
      c.fill(box(76,10,152,97,47),with:.color(.black))
      c.fill(box(79,13,146,91,44),with:.color(.white))
      for x in [126.0,178.0] {
        c.fill(box(x-13,27,26,30,13),with:.color(.blue))
        c.fill(box(x-10,29,20,26,10),with:.color(.black))
        c.fill(box(x-7,30,7,7,4),with:.color(.white))
      }
      c.fill(box(36,55,232,91,36),with:paint)
      for x in [48.0,217.0] {
        c.fill(box(x,77,39,13,6),with:.color(.orange))
        c.fill(box(x+4,77,31,10,5),with:.color(.white))
      }
      c.draw(Text("95").font(.system(size:25,weight:.black)).italic().foregroundColor(.yellow), at:CGPoint(x:152,y:76))
      var smile = Path()
      smile.move(to:CGPoint(x:87,y:99))
      smile.addQuadCurve(to:CGPoint(x:217,y:99),control:CGPoint(x:152,y:110))
      smile.addCurve(to:CGPoint(x:87,y:99),control1:CGPoint(x:194,y:151),control2:CGPoint(x:110,y:151))
      c.fill(smile,with:.color(.black))
      c.clip(to:smile)
      c.fill(box(93,95,118,18,9),with:.color(.white))
    }
  }
}

private struct DashPerformance: View {
  let art: NSImage
  let pose: OmiMascotPose
  let typing: Bool
  let travel: Double
  let direction: CGFloat
  let jumping: Bool
  let reduced: Bool
  @State private var start = Date()
  var body: some View {
    TimelineView(.animation(minimumInterval: 1.0/30, paused: reduced || (!typing && ![.working,.reviewing,.thinking,.success].contains(pose)))) { tick in
      let t = max(0,tick.date.timeIntervalSince(start))
      let run = DashRun(pose:pose,typing:typing,t:t,travel:travel * Double(direction),reduced:reduced)
      GeometryReader { proxy in
        let unit = proxy.size.width / 304
        ZStack {
          if run.stage == .driving && !reduced {
            Canvas { c, size in
              c.scaleBy(x:unit,y:unit)
              for i in 0..<5 {
                  let x = (t * 175 + Double(i)*71).truncatingRemainder(dividingBy:280)
                  c.fill(Path(roundedRect:CGRect(x:x,y:151+Double(i%2)*6,width:21,height:2),cornerRadius:1),with:.color(.secondary.opacity(0.55)))
              }
            }
          }
          Image(nsImage:art).resizable()
            .overlay {
              if !reduced && run.stage != .parked {
                DashWheels(travel:run.wheel,rearOnly:run.stage == .burnout)
              }
            }
            .opacity(1-run.front)
          DashFront().opacity(run.front)
          if run.smoke > 0 {
            Canvas { c, _ in
              c.scaleBy(x:unit,y:unit)
              for i in 0..<15 {
                let p = (t * 1.12 + Double(i)/15).truncatingRemainder(dividingBy:1)
                let r = 6 + 25 * p
                let x = 274 + 22*p + sin(Double(i)*8)*14
                let y = 131 - p * (38 + Double(i%4)*15)
                let puff = Path(ellipseIn:CGRect(x:x-r,y:y-r,width:r*2,height:r*2))
                let shade = Gradient(colors:[.white.opacity(0.9), .gray.opacity(0.04)])
                c.opacity = run.smoke * (1-p) * 0.85
                c.fill(puff,with:.radialGradient(shade,center:CGPoint(x:x,y:y),startRadius:0,endRadius:r))
              }
            }
          }
        }
        .scaleEffect(x: run.stage == .rolling && direction > 0 && !reduced ? -1 : 1, y: 1)
        .overlay(alignment: .topLeading) {
          if run.stage == .rolling && direction > 0 && !reduced {
            Text("95").font(.system(size: 29 * unit, weight: .black)).italic()
              .foregroundStyle(.yellow).shadow(color:.black,radius:unit)
              .background(Color(red:0.95,green:0.2,blue:0.08),in:RoundedRectangle(cornerRadius:unit*6))
              .rotationEffect(.degrees(9)).position(x:unit*29,y:unit*65)
          }
        }
        .frame(width:proxy.size.width,height:unit*166)
        .scaleEffect(x: 1 - abs(run.yaw) / 205, y: 1, anchor: .center)
        .rotationEffect(.degrees(run.yaw / 5), anchor: .center)
        .offset(x:unit*run.x,y: -unit*run.rise - (jumping && !reduced ? 6 : 0))
        .position(x:proxy.size.width/2,y:proxy.size.height/2)
      }
    }
    .onChange(of: pose) { previous, next in
      let driving: [OmiMascotPose] = [.thinking,.working,.reviewing]
      if !driving.contains(previous) || !driving.contains(next) { start = Date() }
    }
    .onChange(of: typing) { _, _ in start = Date() }
  }
}

// Companion accents are visual feedback only. They never trigger tools.
private struct ThoughtCloud: View {
  let seconds: Double
  let reduced: Bool
  var body: some View {
    let t = reduced ? 0 : seconds
    let idea = !reduced && t.truncatingRemainder(dividingBy: 4.8) > 3.2
    ZStack {
      Circle().fill(.white).frame(width: 4).offset(x: -11, y: 14)
      Circle().fill(.white).frame(width: 6).offset(x: -7, y: 10)
      Capsule().fill(Color(red: 1, green: 0.97, blue: 0.88))
      if idea {
        Image(systemName: "lightbulb.fill").foregroundStyle(.orange)
          .font(.system(size: 15)).scaleEffect(1 + 0.08 * sin(t * 5))
      } else {
        HStack(spacing: 3) {
          ForEach(0..<3) { i in
            Circle().fill(Color.brown).frame(width: 4)
              .offset(y: reduced ? 0 : -3 * max(0, sin(t * 4 - Double(i))))
          }
        }
      }
    }
    .frame(width: 33, height: 22)
    .shadow(color: .black.opacity(0.22), radius: 2, y: 1)
    .offset(y: 4 + sin(t * 2) * 2)
    .allowsHitTesting(false).accessibilityHidden(true)
  }
}

private struct TaskAccent: View {
  let id: String
  let seconds: Double
  let reduced: Bool
  private var motif: (String, Color) {
    switch id {
    case "mitsuri": return ("heart.fill", .pink)
    case "itachi": return ("bird.fill", .red)
    case "madara": return ("flame.fill", .orange)
    case "naruto": return ("hurricane", .cyan)
    case "jinwoo": return ("moon.stars.fill", .purple)
    case "nezuko": return ("leaf.fill", .pink)
    case "hinata": return ("circle.hexagongrid.fill", .indigo)
    case "yor": return ("suit.diamond.fill", .red)
    case "anya": return ("sparkles", .yellow)
    default: return ("infinity", .orange)
    }
  }
  var body: some View {
    let angle = reduced ? 0 : seconds * 1.45
    Image(systemName: motif.0)
      .font(.system(size: 15, weight: .semibold))
      .foregroundStyle(motif.1)
      .shadow(color: motif.1.opacity(0.65), radius: 4)
      .rotationEffect(.degrees(id == "naruto" ? angle * 50 : sin(angle) * 9))
      .offset(x: 8 + 3 * cos(angle), y: 8 + 4 * sin(angle))
      .allowsHitTesting(false).accessibilityHidden(true)
  }
}

private struct PetPerformance: View {
  var taskActive = false
  let seated: Bool
  let jumping: Bool
  let travel: Double
  let direction: CGFloat
  let id: String
  let pose: OmiMascotPose
  let look: Double
  let motion: MiniMotion
  let reduced: Bool
  @State private var began = Date()
  var body: some View {
    TimelineView(.animation(minimumInterval: pose == .idle ? 1/12 : 1/24, paused: reduced)) { tick in
      let t = max(0, tick.date.timeIntervalSince(began))
      let frame = PetFrame(id: id, pose: pose, seconds: t, look: look, reduced: reduced)
      let cell = PetCell(id: id, pose: pose, seconds: t, distance: travel,
                         seated: seated, jumping: jumping, reduced: reduced)
      Group {
        if let cell {
          PetDrawing(cell: cell)
            .overlay {
              if pose == .working && !reduced {
                // Short paired key taps, then a rest between words.
                Canvas { context, size in
                  for i in 0..<3 {
                    let phase = (t + 1.8 - Double(i) * 0.28).truncatingRemainder(dividingBy: 1.8)
                    guard phase < 0.42 else { continue }
                    let f = phase / 0.42
                    let x = size.width * (0.49 + Double(i) * 0.045)
                    let y = size.height * (0.54 - 0.06 * f)
                    var ray = Path()
                    ray.move(to: CGPoint(x: x, y: y))
                    ray.addLine(to: CGPoint(x: x + Double(i-1)*2, y: y-5))
                    context.stroke(ray, with: .color(.yellow.opacity(sin(f * .pi))), style: StrokeStyle(lineWidth: 2, lineCap: .round))
                  }
                }.allowsHitTesting(false)
              }
            }
            .scaleEffect(x: pose == .moving && direction < 0 && !reduced ? -1 : 1, y: 1)
        }
      }
        .scaleEffect(x: 1, y: frame.stretch, anchor: .bottom)
        .rotationEffect(.degrees(frame.tilt + motion.step * 2), anchor: .bottom)
        .offset(x: frame.drift, y: -frame.lift - motion.lift)
        .animation(reduced || pose != .landing ? nil : .spring(duration: 0.28, bounce: 0.35), value: pose)
        .animation(reduced ? nil : .easeInOut(duration: 0.16), value: look)
        .overlay(alignment: .topLeading) {
          if taskActive && (pose == .working || pose == .reviewing) {
            TaskAccent(id: id, seconds: t, reduced: reduced)
          }
        }
        .overlay(alignment: .topTrailing) {
          if pose == .thinking {
            ThoughtCloud(seconds: t, reduced: reduced)
          } else if let symbol = frame.symbol {
            Image(systemName: symbol).font(.system(size: 12, weight: .bold))
              .foregroundStyle(.white).padding(6).background(.indigo, in: Circle())
              .offset(y: reduced ? 0 : sin(t * 4) * 2)
          }
        }
    }
    .onChange(of: pose) { _, _ in began = Date() }
  }
}

struct OmiDesktopBuddy: View {
  @AppStorage("omi.miniWalk") private var walkSetting = "false"
  @State private var strolling = false
  @State private var typing = false
  @State private var typingBeat = 0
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
  @AppStorage("omi.miniSize") private var miniSize = 250.0
  @AppStorage("omi.miniMascot") private var savedMascot = "omi"
  private var miniMascot: String { savedMascot == "tara" ? "khushi" : savedMascot }
  private var companionName: String {
    ["omi":"Omi","khushi":"Khushi","mitsuri":"Blossom","itachi":"Cinder","madara":"Onyx","naruto":"Sunny","jinwoo":"Dusk","nezuko":"Peony","hinata":"Iris","yor":"Velvet","anya":"Pip","lightning":"Dash","gojo":"Gojo"][miniMascot] ?? "Omi"
  }
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @FocusState private var focused: Bool
  @State private var expanded = false
  @State private var voiceOpen = false
  @State private var hovering = false
  @AppStorage("omi.pinMini") private var pinMini = "false"
  @AppStorage("omi.previewMini") private var previewMini = "false"
  @State private var controlsPinned = false
  @State private var jumping = false
  @State private var lastJump = Date.distantPast
  @State private var travel = 0.0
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
  @State private var stride = MiniStride()
  @State private var lastDragPoint: CGPoint?
  @State private var dragDirection: CGFloat = 0
  @State private var dragEndedAt: Date?
  @State private var gaze: CGPoint?
  @State private var reaction: OmiMiniState.Outcome?

  private let accent = MiniPalette.accent
  private var windowPadding: CGFloat { perch == nil ? 8 : 1 }
  private var mascotExtent: CGFloat { perch?.layout(side: size * 0.72).extent ?? size * 0.72 }
  private var size: CGFloat { [190, 250, 320].contains(miniSize) ? miniSize : 190 }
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
  private var showActivity: Bool { !expanded && !showsVoice && (previewOpen || previewMini == "true") && hasActivity }
  private var showControls: Bool {
    expanded || hovering || pinMini == "true" || controlsPinned || optionsOpen || showActivity || showsVoice || hasUnreadReply || !state.status.isEmpty
  }
  private var width: CGFloat {
    if optionsOpen { return max(280, size) }
    return showsVoice ? max(308, size) : expanded ? 410 : showActivity ? 346 : max(154, size)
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
    .onReceive(NotificationCenter.default.publisher(for: Notification.Name("OmiMiniOutside"))) { _ in
      guard (optionsOpen || expanded), !pickingAttachments else { return }
      focused = false
      expanded = false
      optionsOpen = false
      showingRecentChats = false
      controlsPinned = false
    }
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
    .onChange(of: draft) { _, text in
      store.voiceDraft = text
      typing = focused && expanded && !text.isEmpty
      typingBeat &+= 1
    }
    .task(id: typingBeat) {
      guard typing else { return }
      do { try await Task.sleep(for: .milliseconds(1100)) } catch { return }
      typing = false
    }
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
    .onChange(of: state.voice) { _, voice in
      if !voiceBusy { voiceOpen = !voice.error.isEmpty }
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

  private var canStroll: Bool {
    miniMascot != "khushi" && walkSetting == "true" && !reduceMotion && state.ready && !pending && !hovering &&
      !expanded && !optionsOpen && !showsVoice && !showActivity && !hasUnreadReply &&
      !pickingAttachments && !controlsPinned && !jumping && perch == nil && dragStart == nil &&
      dragEndedAt == nil && reaction == nil && (state.phase == nil || state.phase == .idle)
  }

  @MainActor private func stroll() async {
    guard canStroll else { return }
    var right = true
    while !Task.isCancelled {
      do { try await Task.sleep(for: .seconds(18)) } catch { return }
      guard canStroll else { return }
      guard let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }), panel.isVisible,
            let start = mascotAnchor, let bounds = panel.screen?.visibleFrame else { continue }
      let span = MiniWalk.span(x: start.x, bounds: bounds, inset: max(66, mascotExtent / 2 + windowPadding) + 4, right: right)
      guard abs(span) > 20 else { continue }
      right = !right
      strolling = true
      defer {
        strolling = false
        if dragStart == nil { travel = 0; dragDirection = 0 }
      }
      for step in 1...(2 * MiniWalk.halfSteps) {
        guard canStroll, panel.isVisible, panel.screen?.visibleFrame == bounds else { return }
        let offset = MiniWalk.offset(step: step, span: span)
        dragDirection = (step <= MiniWalk.halfSteps) == (span > 0) ? 1 : -1
        travel = step <= MiniWalk.halfSteps ? abs(offset) : 2 * abs(span) - abs(offset)
        positionWindow(at: CGPoint(x: start.x + offset, y: start.y))
        do { try await Task.sleep(for: .milliseconds(MiniWalk.tickMilliseconds)) } catch { return }
      }
    }
  }

  private var mascotPose: OmiMascotPose {
    if dragStart != nil { return .moving }
    if strolling && canStroll { return .moving }
    if dragEndedAt != nil && !reduceMotion { return .landing }
    if activeMic { return .listening }
    if let phase = state.phase, phase != .idle, !(miniMascot == "khushi" && state.typing == true) { return phase }
    if miniMascot != "khushi" && typing && focused && expanded { return .working }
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

  private func bouncePet(hover: Bool = false) {
    guard miniMascot != "khushi", !reduceMotion, !jumping, dragStart == nil,
          Date().timeIntervalSince(lastJump) >= (hover ? MiniWalk.hoverCooldown : 0.72) else { return }
    lastJump = Date()
    withAnimation(.easeOut(duration: MiniWalk.jumpSeconds)) { jumping = true }
    DispatchQueue.main.asyncAfter(deadline: .now() + MiniWalk.jumpSeconds) {
      withAnimation(.easeInOut(duration: MiniWalk.jumpSeconds + 0.06)) { jumping = false }
    }
  }

  private func activatePet() {
    bouncePet()
    openInOmi()
  }

  @ViewBuilder private var petArtwork: some View {
    let motion = MiniMotion(distance: travel, moving: mascotPose == .moving, working: mascotPose == .working || mascotPose == .reviewing, jumping: false, reduced: reduceMotion)
    if miniMascot == "lightning", let art = DashArt.image {
      DashPerformance(art: art, pose: mascotPose,
                      typing: state.typing == true || (typing && focused && expanded && !pending),
                      travel: travel, direction: dragDirection, jumping: false, reduced: reduceMotion)
    } else if PetCell.ids.contains(miniMascot) {
      PetPerformance(taskActive: state.busy, seated: perch != nil, jumping: false, travel: travel, direction: dragDirection,
                     id: miniMascot, pose: mascotPose, look: Double(gaze?.x ?? 0), motion: motion, reduced: reduceMotion)
    } else if miniMascot == "khushi", perch != nil {
      KhushiSeated(reduceMotion: reduceMotion)
    } else if miniMascot == "khushi" {
      KhushiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
    } else {
      OmiMascotAnimation(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)
    }
  }

  private var mascot: some View {
    let jumpOffset: CGFloat = miniMascot != "khushi" && jumping && !reduceMotion && dragStart == nil ? -5 : 0
    return petArtwork
    .offset(y: jumpOffset)
    .frame(width: mascotExtent, height: mascotExtent)
    .background {
      Color.clear.task(id: canStroll) { await stroll() }
    }
    .contentShape(Rectangle())
    .onContinuousHover { phase in
      switch phase {
      case .active(let location):
        if gaze == nil { bouncePet(hover: true) }
        let extent = mascotExtent
        gaze = CGPoint(x: location.x / extent - 0.5, y: location.y / extent - 0.5)
      case .ended:
        gaze = nil
      }
    }
    .onTapGesture { activatePet() }
    .gesture(DragGesture(minimumDistance: 4, coordinateSpace: .global)
      .onChanged { value in
        guard let window = NSApp.windows.first(where: { $0.title == "Omi mini" }) else { return }
        let pointer = NSEvent.mouseLocation
        if let lastDragPoint, abs(pointer.x - lastDragPoint.x) >= 1 {
          dragDirection = pointer.x > lastDragPoint.x ? 1 : -1
        }
        if let previous = lastDragPoint {
          travel += hypot(pointer.x - previous.x, pointer.y - previous.y)
        }
        lastDragPoint = pointer
        if dragStart == nil {
          let frame = window.frame
          let cap = mascotExtent / 2 + windowPadding
          let centerY = opensAbove ? frame.minY + cap : frame.maxY - cap
          perch = nil
          // After this first event both pointer and window use AppKit screen coordinates.
          if abs(value.translation.width) > 0 { dragDirection = value.translation.width < 0 ? -1 : 1 }
          dragStart = CGPoint(x: pointer.x - frame.midX - mascotOffset - value.translation.width,
                              y: pointer.y - centerY + value.translation.height)
        }
        if miniMascot != "khushi" && miniMascot != "omi" {
          if stride.turnPoint == nil {
            stride.track(CGPoint(x: pointer.x - value.translation.width, y: pointer.y))
          }
          stride.track(pointer)
          dragDirection = stride.facing
        }
        if let dragStart {
          positionWindow(at: CGPoint(x: pointer.x - dragStart.x, y: pointer.y - dragStart.y))
        }
      }
      .onEnded { _ in
        if dragStart != nil, let anchor = mascotAnchor,
           let panel = NSApp.windows.first(where: { $0 is OmiMiniPanel }),
           let seat = KhushiPerch.match(anchor, side: size * 0.72, pet: miniMascot, below: panel) {
          perch = seat
          positionWindow(at: seat.layout(side: size * 0.72).center)
        } else if dragStart != nil { dragEndedAt = .now }
        travel = 0
        dragStart = nil
        lastDragPoint = nil
        stride = MiniStride()
        dragDirection = 0
        if showsComposer { focused = true }
      })
    .help("Click to open Omi. Drag to move Mini.")
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(companionName + " mascot")
    .accessibilityValue(perch == nil ? mascotPose.accessibilityText : "On window edge")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction { activatePet() }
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
        else if !state.voice.finishing && !pending {
          focused = false
          expanded = false
          previewOpen = false
          voiceOpen = true
          store.send("startDictation", fields: ["text": draft])
        }
      }
      .disabled(pending && !activeMic)
      .help(pending && !activeMic ? "Finish or stop the current task first" : "Dictate in Mini")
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
      : state.voice.listening ? (state.voice.holdToTalk ? "Release Fn to send your command" : "Pause or stop to send")
      : voiceBusy ? "Preparing your request" : "Hold Fn or click the mic to speak"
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
      if !state.voice.error.isEmpty && !voiceBusy && !pending {
        iconButton("arrow.clockwise", title: "Retry voice request") { store.send("startDictation") }
      }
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
        optionRow("Open Omi", icon: "arrow.up.right.square") { openInOmi() }
        Divider().padding(.vertical, 3)
        optionRow("Hide Mini", icon: "eye.slash") {
          collapse()
          NSApp.windows.first(where: { $0.title == "Omi mini" })?.orderOut(nil)
          UserDefaults.standard.set(true,forKey:"omi.miniHidden")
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

// Exercise the release catalogue without loading chats, providers, automation or device services.
@MainActor enum MiniRenderCheck {
  static func run() -> Bool {
    let names = PetCell.ids + ["OmiMascot", "KhushiSpritesheet", "KhushiSeated", "lightning", "walk0", "walk5", "seat0", "seat5", "stand0", "stand5", "run0", "run5"]
    for name in names where NSImage(named: name) == nil {
      print("Missing Mini art: " + name)
      return false
    }
    guard let dash = DashArt.image else { return false }
    for side in [190.0, 250.0, 320.0] {
      func renders<V: View>(_ view: V) -> Bool {
        let renderer = ImageRenderer(content: view.frame(width: side * 0.72, height: side * 0.72))
        guard let cg = renderer.cgImage else { return false }
        let bitmap = NSBitmapImageRep(cgImage: cg)
        for x in stride(from: 1, to: bitmap.pixelsWide, by: 5) {
          for y in stride(from: 1, to: bitmap.pixelsHigh, by: 5) {
            if (bitmap.colorAt(x: x, y: y)?.alphaComponent ?? 0) > 0.25 { return true }
          }
        }
        return false
      }
      for id in PetCell.ids {
        for pose: OmiMascotPose in [.moving, .working, .idle, .thinking, .success] {
          guard let cell = PetCell(id: id, pose: pose, seconds: 0.2, distance: 35, seated: false, jumping: false, reduced: false),
                renders(PetDrawing(cell: cell)) else { print("Failed Mini sprite: " + id); return false }
        }
      }
      guard renders(KhushiSeated(reduceMotion: true)),
            renders(KhushiMascotAnimation(pose: .working, gaze: nil, dragDirection: 0, reduceMotion: true)),
            renders(OmiMascotAnimation(pose: .thinking, gaze: nil, dragDirection: 0, reduceMotion: true)),
            renders(Image(nsImage: dash).resizable().scaledToFit()),
            renders(DashFront().aspectRatio(304.0/166.0, contentMode: .fit))
      else { print("Failed original or Dash preview"); return false }
    }
    return true
  }
}
