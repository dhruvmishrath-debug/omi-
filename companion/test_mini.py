"""Offline native Mini contracts. Never activate or click the user's windows."""
from pathlib import Path
import re
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
MAC = ROOT / "macos/Omi-macOS"
MINI = (MAC / "OmiMini.swift").read_text()


class MiniTests(unittest.TestCase):
    def test_thinking_keeps_original_pose_without_extra_laptop(self):
        import hashlib
        body = (MAC / "OmiMascotAnimation.swift").read_text()
        original = body[body.index("struct KhushiMascotAnimation:"):]
        self.assertEqual(hashlib.sha256(original.encode()).hexdigest(), "32b3baf86c08d6572a5fcfe6d863c0fcd19ae9232827b81f10e6240761aab8d6")
        self.assertNotIn("MiniLaptop(", MINI)
        self.assertIn('miniMascot != "khushi" && walkSetting', MINI)
        self.assertIn('guard miniMascot != "khushi", !reduceMotion', MINI)
        self.assertIn("pose == .working || pose == .reviewing ? 2", MINI)

    def test_drag_and_thought(self):
        self.assertIn("if dragStart != nil { return .moving }", MINI)
        self.assertIn("ThoughtCloud(seconds: t, reduced: reduced)", MINI)
        self.assertNotIn("ellipsis.bubble.fill", MINI)
        self.assertIn("if pose == .working && !reduced", MINI)

    def test_options_and_outside_click_wiring(self):
        menu = MINI.split('optionRow("New chat"', 1)[1].split('private func optionRow', 1)[0]
        self.assertEqual(re.findall(r'optionRow\("([^"]+)"', menu), ["Recent chats", "Open Omi", "Hide Mini"])
        self.assertNotIn("choices(", menu)
        delegate = (MAC / "AppDelegate.swift").read_text()
        for hook in ["addGlobalMonitorForEvents", "addLocalMonitorForEvents", "event.window !== panel"]:
            self.assertIn(hook, delegate)
        close = MINI.split('Notification.Name("OmiMiniOutside")', 1)[1].split('.onAppear', 1)[0]
        for field in ["optionsOpen", "expanded", "focused"]:
            self.assertIn(field + " = false", close)
        self.assertNotIn('draft =', close)
        self.assertNotIn('attachments =', close)
        self.assertIn('.onTapGesture { activatePet() }', MINI)
        self.assertIn('openInOmi()', MINI.split('private func activatePet()',1)[1].split('private var mascot:',1)[0])

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_motion_for_all_assets(self):
        ids = "omi khushi mitsuri itachi madara naruto jinwoo nezuko hinata yor anya lightning gojo".split()
        for pet in ids:
            self.assertIn('"' + pet + '":', MINI)
            if pet not in ("omi", "khushi"):
                art = MAC / "Assets.xcassets" / (pet + ".imageset") / (pet + ".png")
                self.assertTrue(art.read_bytes().startswith(b"\x89PNG"))
        poses = (MAC / "OmiMascotAnimation.swift").read_text().split("///")[0]
        source = poses + MINI[MINI.index("struct MiniMotion {"):MINI.index("private struct PetDrawing")]
        for view in ("OmiMascotAnimation", "KhushiMascotAnimation"):
            self.assertIn(view + "(pose: mascotPose, gaze: gaze, dragDirection: dragDirection, reduceMotion: reduceMotion)", MINI)
        self.assertIn("KhushiSeated(reduceMotion: reduceMotion)", MINI)
        subprocess.run(["swift", "-"], input="import Foundation\n" + source + """
for pet in %s {
  let poses: [OmiMascotPose] = [.idle,.curious,.listening,.thinking,.reviewing,.working,.approval,.success,.error,.resting,.moving,.landing]
  for pose in poses {
    let still = PetFrame(id:pet,pose:pose,seconds:0.4,look:0.45,reduced:true)
    precondition(still.tilt == 0 && still.stretch == 1 && still.lift == 0 && still.drift == 0)
    let live = PetFrame(id:pet,pose:pose,seconds:0.4,look:0.45,reduced:false)
    precondition(pose == .moving || live.tilt != 0 || live.stretch != 1 || live.drift != 0 || live.lift != 0)
  }
  if PetCell.ids.contains(pet) {
    func cell(_ pose:OmiMascotPose,_ t:Double=0,_ distance:Double=0,_ reduce:Bool=false) -> PetCell? {
      PetCell(id:pet,pose:pose,seconds:t,distance:distance,seated:true,jumping:false,reduced:reduce)
    }
    for (pose,t,d,row) in [(OmiMascotPose.idle,0.0,0.0,0),(.idle,2.9,0,1),(.working,0,0,2),(.moving,0,0,1),(.moving,0.21,10,2),(.success,0,0,2)] {
      let c = cell(pose,t,d)!
      precondition(c.row == row && CGRect(origin:.zero,size:c.canvas).contains(c.rect))
    }
    precondition(cell(.idle,2.9,0,true)!.row == 0)
    precondition(cell(.moving,0.08,999)!.row == 1)
    precondition(cell(.moving,0.17,999)!.row == 1)
    for n in 0..<4 {
      let stride = cell(.moving,Double(n)/5 + 0.01,0)!
      precondition(stride.sheet.hasPrefix("run") && stride.row == (n+1)%%4)
    }
    for (pose,time,row) in [(OmiMascotPose.idle,0.0,0),(.idle,2.5,1),(.thinking,0.0,2)] {
      let stand = PetCell(id:pet,pose:pose,seconds:time,distance:0,seated:false,jumping:false,reduced:false)!
      precondition(stand.sheet.hasPrefix("stand") && stand.row == row)
    }
  }
  func frame(_ walk:Bool=false, work:Bool=false, jump:Bool=false, reduce:Bool=false)->MiniMotion {
    MiniMotion(distance:18,moving:walk,working:work,jumping:jump,reduced:reduce)
  }
  precondition(frame().lift == 0 && !frame().laptop, pet)
  precondition(frame(true).step > 0.9 && frame(true).lift <= 4, pet)
  precondition(frame(work:true).laptop, pet)
  precondition(frame(jump:true).lift == 6, pet)
  precondition(frame(true,jump:true,reduce:true).lift == 0, pet)
}
""" % str(ids).replace("'", '"'), text=True, check=True)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_dash_display_mask(self):
        source = MINI[MINI.index("@MainActor enum DashArt"):MINI.index("struct MiniMotion")]
        asset = MAC / "Assets.xcassets/lightning.imageset/lightning.png"
        subprocess.run(["swift", "-", str(asset)], input="import AppKit\n" + source + """
let art = NSImage(contentsOfFile: CommandLine.arguments[1])!
precondition(art.setName("lightning"))
let pixels = MainActor.assumeIsolated { NSBitmapImageRep(data: DashArt.image!.tiffRepresentation!)! }
func alpha(_ x:Int,_ y:Int)->CGFloat {
  pixels.colorAt(x:x*pixels.pixelsWide/304,y:y*pixels.pixelsHigh/166)!.alphaComponent
}
precondition(alpha(0,0)==0 && alpha(303,165)==0 && alpha(12,150)==0)
precondition(alpha(120,90)>0.95 && alpha(276,57)>0.95 && alpha(215,10)>0.95)
""", text=True, check=True)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_voice_authorization_only_when_undecided(self):
        # Run the actual authorization branches against simulated OS statuses.
        voice = (MAC / "OmiVoice.swift").read_text()
        start = voice.index("  func start(")
        end = voice.index("  private func beginRecognition", start)
        harness = """
import Foundation
typealias RCTPromiseResolveBlock = (Bool) -> Void
typealias RCTPromiseRejectBlock = () -> Void
enum Access { case authorized, notDetermined, restricted, denied }
enum Device { case audio }
enum SFSpeechRecognizer {
  static var state = Access.notDetermined
  static var requests = 0
  static func authorizationStatus() -> Access { state }
  static func requestAuthorization(_ callback: (Access) -> Void) {
    requests += 1; state = .authorized; callback(state)
  }
}
enum AVCaptureDevice {
  static var state = Access.notDetermined
  static var requests = 0
  static func authorizationStatus(for: Device) -> Access { state }
  static func requestAccess(for: Device, completion: (Bool) -> Void) {
    requests += 1; state = .authorized; completion(true)
  }
}
class Voice {
  var recognitionID = UUID()
  func stopEngine() { recognitionID = UUID() }
  func beginRecognition(id: UUID, resolve: RCTPromiseResolveBlock) { resolve(true) }
""" + voice[start:end] + """
}
let voice = Voice()
func attempt(_ expected: Bool) {
  var result: Bool?
  voice.start({ result = $0 }, rejecter: {})
  let limit = Date().addingTimeInterval(1)
  while result == nil && Date() < limit {
    RunLoop.main.run(until: Date().addingTimeInterval(0.01))
  }
  precondition(result == expected)
}
attempt(true)
attempt(true)
AVCaptureDevice.state = .denied
attempt(false)
SFSpeechRecognizer.state = .restricted
attempt(false)
precondition(SFSpeechRecognizer.requests == 1 && AVCaptureDevice.requests == 1)
"""
        subprocess.run(["swift", "-"], input=harness, text=True, check=True, timeout=30)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_perch_contact_and_menu_bar_fit(self):
        source = MINI[MINI.index("  static func fit("):MINI.index("  static func match(")]
        subprocess.run(["swift", "-"], input="""
import Foundation
enum KhushiSeated { static let palmOffset:CGFloat = 490.0 / 724 - 0.5 }
enum Perch {
""" + source + """
}
for contact in [CGFloat(0.45), CGFloat(0.24), KhushiSeated.palmOffset] {
  for edge in [CGFloat(400),CGFloat(799)] {
    let seat = Perch.fit(x:200,edge:edge,top:800,side:136,contact:contact)
    precondition(seat.center.y + seat.extent/2 <= 800)
    precondition(abs(seat.center.y - seat.extent*contact - (edge == 400 ? 400 : 747)) < 0.01)
  }
}
""", text=True, check=True)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_walk_returns_and_stays_inside_screen(self):
        source = MINI[MINI.index("struct MiniWalk {"):MINI.index("struct MiniMotion {")]
        subprocess.run(["swift", "-"], input="import CoreGraphics\n"+source+"""
var motion = MiniStride()
motion.track(.zero)
motion.track(CGPoint(x:20,y:0))
precondition(motion.facing == 1)
motion.track(CGPoint(x:19,y:1))
precondition(motion.facing == 1)
motion.track(CGPoint(x:10,y:1))
precondition(motion.facing == -1)
motion.track(CGPoint(x:10,y:1))
precondition(motion.facing == -1)
let screen = CGRect(x:-1440,y:0,width:1440,height:900)
for x:CGFloat in [-1370,-721,-70] {
  for right in [false,true] {
    let span = MiniWalk.span(x:x,bounds:screen,inset:70,right:right)
    precondition(abs(span)==88)
    precondition(MiniWalk.halfSteps * MiniWalk.tickMilliseconds >= 3000)
    precondition(MiniWalk.jumpSeconds >= 0.3 && MiniWalk.hoverCooldown >= 2)
    for step in 0...144 {
      let delta = MiniWalk.offset(step:step,span:span)
      precondition(x+delta >= -1370 && x+delta <= -70)
      if step==72 { precondition(delta==span) }
      if step==144 { precondition(abs(delta)<0.01) }
    }
  }
}
""",text=True,check=True)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_dash_burnout_drive_drift(self):
        poses = (MAC / "OmiMascotAnimation.swift").read_text().split("///")[0]
        source = MINI[MINI.index("struct DashRun {"):MINI.index("private struct DashFront")]
        subprocess.run(["swift","-"],input=poses+source+"""
func sample(_ pose:OmiMascotPose, _ t:Double, typing:Bool=false, reduced:Bool=false) -> DashRun {
  DashRun(pose:pose,typing:typing,t:t,travel:10,reduced:reduced)
}
let burn = sample(.working,0.4,typing:true)
precondition(burn.stage == .burnout && burn.x == 0 && burn.wheel != 0 && burn.smoke > 0)
for pose: OmiMascotPose in [.thinking,.working,.reviewing] {
  let drive = sample(pose,0.7)
  precondition(drive.stage == .driving && drive.x < 0 && drive.wheel != 0)
}
precondition(sample(.success,0.3).yaw < -20 && sample(.success,1.4).front == 1)
precondition(sample(.error,0.8).front == 0 && sample(.approval,0.3).stage == .parked)
for pose: OmiMascotPose in [.working,.success,.moving] {
  let still = sample(pose,0.3,reduced:true)
  precondition(still.smoke == 0 && still.x == 0 && still.wheel == 0)
}
""",text=True,check=True)

    @unittest.skipUnless(shutil.which("swift"), "Swift compiler required")
    def test_original_khushi_frames(self):
        code = (MAC / "OmiMascotAnimation.swift").read_text()
        source = code[:code.index("///")] + code[code.index("struct KhushiMascotAnimation:"):code.index("/// All three")]
        subprocess.run(["swift","-"],input=source+"""
extension KhushiMascotAnimation {
  static func verify() {
    let cases: [(OmiMascotPose,Int,Int)] = [(.idle,0,6),(.moving,1,8),(.approval,3,4),(.success,4,5),(.error,5,8),(.resting,5,8),(.thinking,6,6),(.working,7,6),(.reviewing,8,6)]
    for (pose,row,count) in cases {
      let view = Self(pose:pose,gaze:nil,dragDirection:1,reduceMotion:false)
      let frames = Set((0..<100).map{ view.frame(at:Double($0)/40).column })
      precondition(view.frame(at:0).row == row && frames.count == count)
    }
    precondition(Self(pose:.moving,gaze:nil,dragDirection:-1,reduceMotion:false).frame(at:0).row == 2)
    for i in 0..<16 {
      let a = Double(i) * .pi / 8
      let f = Self(pose:.curious,gaze:CGPoint(x:sin(a),y:-cos(a)),dragDirection:0,reduceMotion:false).frame(at:0)
      precondition(f.row == 9+i/8 && f.column == i%8)
    }
  }
}
MainActor.assumeIsolated { KhushiMascotAnimation.verify() }
""",text=True,check=True)
