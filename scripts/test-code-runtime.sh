#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
src=macos/Omi-macOS/OmiSecureStore.swift
{
echo 'import Foundation
typealias RCTPromiseResolveBlock = (Any?) -> Void
typealias RCTPromiseRejectBlock = (String,String,Error?) -> Void'
sed -n '/^private final class OmiWorkspaceCommandOutputBox:/,/^}/p' "$src"
echo 'final class Runner {'
for fn in checkSource readCodePage runWorkspaceCommand workspaceFileURL; do
 sed -n "/^  .*func $fn(/,/^  }$/p" "$src"
done
cat <<'SWIFT'
}
let folder=CommandLine.arguments[1]
let runner=Runner()
let sem=DispatchSemaphore(value:0)
let reject:RCTPromiseRejectBlock={code,message,_ in fatalError(code+message)}
runner.checkSource("def f(:",ext:"py",resolver:{ value in
  precondition((value as! String).contains("SyntaxError"))
  print("Python diagnostic:", value!)
  sem.signal()
},rejecter:reject)
sem.wait()
runner.checkSource("const a = ;",ext:"mjs",resolver:{value in
  precondition((value as! String).contains("SyntaxError"))
  print("JavaScript diagnostic:", value!)
  sem.signal()
},rejecter:reject)
sem.wait()
let path=folder+"/large.txt"
FileManager.default.createFile(atPath:path,contents:nil)
let handle=FileHandle(forWritingAtPath:path)!
let offset:UInt64=20*1024*1024*1024-65536
try handle.seek(toOffset:offset)
try handle.write(contentsOf:Data(repeating:65,count:65536))
try handle.close()
runner.readCodePage(folder,path:"large.txt",page:Int(offset/65536),resolver:{ value in
 let obj=value as! [String:Any]
 precondition(obj["pages"] as! Int == 327680 && (obj["text"] as! String).count == 65536)
 print("PASS 20 GiB sparse file · last page")
 sem.signal()
},rejecter:reject)
sem.wait()
if CommandLine.arguments.count==3 {
 let source=try String(contentsOfFile:CommandLine.arguments[2],encoding:.utf8)
 try source.write(toFile:folder+"/fibonacci.py",atomically:true,encoding:.utf8)
 print("$ python3 -I -S fibonacci.py")
 runner.runWorkspaceCommand(folder,command:"python3 -I -S fibonacci.py",resolver:{result in
  let data=result as! [String:Any]
  print(data["output"]!)
  precondition(data["exitCode"] as! Int32 == 0 && data["output"] as! String == "0 1 1 2 3 5 8 13 21 34\n")
  sem.signal()
 },rejecter:reject)
 sem.wait()
}
SWIFT
} > "$temp/main.swift"
swift "$temp/main.swift" "$temp" "$@"
