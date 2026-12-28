"""Exercise the native writer on temporary fixtures without opening Omi."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


@unittest.skipUnless(sys.platform == 'darwin', 'macOS Swift required')
class ProjectCopies(unittest.TestCase):
    def test_non_destructive_dated_writes_and_symlink_rejection(self):
        root = Path(__file__).resolve().parents[1]
        source = (root / 'macos/Omi-macOS/OmiSecureStore.swift').read_text()
        method = source[source.index('  func saveProjectItem('):source.index('  @objc(phoneUpdates:')]
        path = source[source.index('  private static func workspaceFileURL'):source.index('  @objc(readAttachments:')]
        swift = """
import Foundation
typealias RCTPromiseResolveBlock = (Any?) -> Void
typealias RCTPromiseRejectBlock = (String?,String?,Error?) -> Void
class Writer {
""" + method + path + """
}
let root = CommandLine.arguments[1]
let writer = Writer()
func save(_ kind: String, _ day: String, _ text: String, _ allowed: Bool) {
  let wait = DispatchSemaphore(value: 0)
  writer.saveProjectItem(root, day:day, kind:kind, content:text, resolver:{ _ in
    precondition(allowed);wait.signal()
  }, rejecter:{ _,_,_ in precondition(!allowed);wait.signal() })
  precondition(wait.wait(timeout:.now()+5) == .success)
}
save("chat","2026-03-12","{}",true)
save("chat","2026-03-12","{}",true)
save("review","2026-03-13","{}",true)
save("image","2026-03-13","iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",true)
save("chat","../escape","{}",false)
save("chat","2026-04-01","{}",false)
"""
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / 'project'
            folder = project / 'Omi'
            folder.mkdir(parents=True)
            (folder / '2026-04-01').symlink_to(temp)
            subprocess.run(['swift', '-', str(project)], input=swift, text=True, check=True)
            self.assertEqual(len(list((folder/'2026-03-12').glob('chat-*.json'))), 2)
            self.assertEqual(len(list((folder/'2026-03-13').glob('review-*.json'))), 1)
            self.assertEqual(len(list((folder/'2026-03-13').glob('image-*.png'))), 1)
            self.assertFalse(list(Path(temp).glob('*.json')))
