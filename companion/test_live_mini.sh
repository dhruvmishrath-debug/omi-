#!/bin/bash
# Run the production SwiftUI pet views in an isolated host using a compiled asset catalogue.
set -eu
cd "$(dirname "$0")/../macos/Omi-macOS"
out=$(mktemp -d /private/tmp/OmiMotion.XXXXXXXX)
echo "$out"
bundle="$out/Motion.app/Contents"
mkdir -p "$bundle/MacOS" "$bundle/Resources"
cp "$1/Contents/Resources/Assets.car" "$bundle/Resources/"
plutil -create xml1 "$bundle/Info.plist"
plutil -insert CFBundleExecutable -string Motion "$bundle/Info.plist"
plutil -insert CFBundleIdentifier -string dev.omi.Motion "$bundle/Info.plist"
plutil -insert CFBundlePackageType -string APPL "$bundle/Info.plist"
cp OmiMascotAnimation.swift "$out/main.swift"
sed -n '/^@MainActor enum DashArt/,/^struct OmiDesktopBuddy: View/p' OmiMini.swift | sed '$d' >> "$out/main.swift"
cat >> "$out/main.swift" <<'SWIFT'
@MainActor final class Phase: ObservableObject {
  @Published var pose = OmiMascotPose.idle
  @Published var typing = false
  @Published var distance = 0.0
  @Published var direction = 1.0
}
struct Gallery: View {
  @ObservedObject var s: Phase
  let names = ["omi","khushi","lightning"] + PetCell.ids
  @ViewBuilder func pet(_ id:String) -> some View {
    switch id {
    case "omi": OmiMascotAnimation(pose:s.pose,gaze:nil,dragDirection:s.direction,reduceMotion:false)
    case "khushi":
      KhushiMascotAnimation(pose:s.pose,gaze:nil,dragDirection:s.direction,reduceMotion:false)
    case "lightning":
      DashPerformance(art:DashArt.image!,pose:s.pose,typing:s.typing,travel:s.distance,direction:s.direction,jumping:false,reduced:false)
    default:
      PetPerformance(taskActive:!s.typing,seated:false,jumping:false,travel:s.distance,direction:s.direction,id:id,pose:s.pose,look:0,motion:MiniMotion(distance:s.distance,moving:s.pose == .moving,working:s.pose == .working,jumping:false,reduced:false),reduced:false)
    }
  }
  var body: some View {
    Grid(horizontalSpacing:0,verticalSpacing:0) {
      ForEach(0..<3) { row in
        GridRow {
          ForEach(0..<5) { col in
            let i = row*5 + col
            Group { if i < names.count { pet(names[i]) } else { Color.clear } }.frame(width:132,height:132)
          }
        }
      }
    }.background(Color(red:0.17,green:0.19,blue:0.24))
  }
}
@MainActor func check() {
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)
  guard DashArt.image != nil else { print("Missing Dash", Bundle.main.bundlePath); exit(1) }
  let s = Phase()
  let host = NSHostingView(rootView:Gallery(s:s))
  let w = NSPanel(contentRect:NSRect(x:0,y:0,width:660,height:396),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
  w.contentView = host
  w.center()
  w.orderFrontRegardless()
  func sample(_ name:String, _ seconds:Double) {
    RunLoop.main.run(until:Date().addingTimeInterval(seconds))
    let rep = host.bitmapImageRepForCachingDisplay(in:host.bounds)!
    host.cacheDisplay(in:host.bounds,to:rep)
    try! rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:name+".png"))
  }
  sample("idle",0.45)
  s.pose = .moving
  for dir in [1.0,-1.0] {
    s.direction = dir
    for n in 0...3 {
      s.distance=Double(n*9)
      sample((dir>0 ? "right":"left")+String(n),0.21)
    }
  }
  s.pose = .working; s.typing = true
  sample("burnout",0.32); sample("typing",0.28)
  s.typing = false; s.pose = .thinking
  sample("drive",0.46); sample("thinking",0.24)
  s.pose = .success
  sample("drift",0.48); sample("front",0.92)
  w.orderOut(nil)
}
MainActor.assumeIsolated { check() }
SWIFT
cd "$out"
swiftc -target arm64-apple-macosx14.0 main.swift -o "$bundle/MacOS/Motion"
"$bundle/MacOS/Motion"
