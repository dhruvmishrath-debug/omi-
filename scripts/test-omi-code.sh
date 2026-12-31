#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
{
echo 'import AppKit'
sed -n '/^final class OmiCodeWindow/,$p' macos/Omi-macOS/OmiSecureStore.swift
cat <<'SWIFT'
extension OmiCodeWindow {
 static func verify() throws {
  let _ = NSApplication.shared
  let file = URL(fileURLWithPath: CommandLine.arguments[1])
  let root = file.deletingLastPathComponent()
  let large = root.appendingPathComponent("large.txt")
  let original = String(repeating:"x",count:8*1024*1024)
  try writeInline(root:root,file:large,path:"large.txt",original:nil,text:original)
  try writeInline(root:root,file:large,path:"large.txt",original:original,text:"updated")
  print("PASS 8 MiB create and edit")
  let inline = root.appendingPathComponent("main.py")
  try writeInline(root:root,file:inline,path:"main.py",original:nil,text:"print(1)")
  try writeInline(root:root,file:inline,path:"main.py",original:"print(1)",text:"print(2)")
  for old in [nil,"print(1)"] as [String?] {
    do { try writeInline(root:root,file:inline,path:"main.py",original:old,text:"oops");fatalError("conflict missed") } catch {}
  }
  let text = try String(contentsOf:inline,encoding:.utf8)
  precondition(text == "print(2)")
  let command = Process()
  command.executableURL = URL(fileURLWithPath:"/bin/zsh")
  command.arguments = ["-c","python3 main.py"]
  command.currentDirectoryURL = root
  let output = Pipe()
  command.standardOutput = output
  try command.run()
  command.waitUntilExit()
  precondition(command.terminationStatus == 0 && output.fileHandleForReading.readDataToEndOfFile() == Data("2\n".utf8))
  print("PASS inline create, save, conflicts, Python execution")
  try create(root, name:file.lastPathComponent)
  for name in [file.lastPathComponent, "../outside", ".env"] {
    do { try create(root,name:name); fatalError("unexpected create") } catch {}
  }
  try Data("let x = 1".utf8).write(to:file)
  try open {file}
  try open {file}
  precondition(editors.count == 1)
  let controller = editors[file]!
  let view = controller.editor
  precondition(view.string == "let x = 1")
  view.insertText("2", replacementRange:NSRange(location:8,length:1))
  precondition(controller.window!.isDocumentEdited)
  view.undoManager!.undo()
  precondition(view.string == "let x = 1")
  view.insertText("3", replacementRange:NSRange(location:8,length:1))
  controller.saveCode()
  let result = try String(contentsOf:file,encoding:.utf8)
  precondition(result == "let x = 3" && !controller.window!.isDocumentEdited)
  try Data("external".utf8).write(to:file)
  do { try controller.writeChanges(); fatalError("conflict missed") } catch {}
  let external = try Data(contentsOf:file)
  precondition(external == Data("external".utf8))
  controller.close()
  print("PASS open, reuse, edit, undo, save, close")
 }
}
try OmiCodeWindow.verify()
SWIFT
} > "$temp/test.swift"
swift "$temp/test.swift" "$temp/example.swift"
