import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from host import API, Host


class HostTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        saved = root / "saved.json"
        saved.write_text(json.dumps({
            "tasks": ["Existing"],
            "conversations": {"Existing": [{"role": "user", "text": "Hello"}]},
        }))
        self.host = Host(saved, root / "mobile.json", "test-model")
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), API)
        self.server.host = self.host
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.directory.cleanup()

    def request(self, path, key=None, body=None):
        headers = {"Authorization": f"Bearer {key}"} if key else {}
        if body is not None:
            headers["Content-Type"] = "application/json"
        request = Request(f"http://127.0.0.1:{self.server.server_port}{path}",
                          None if body is None else json.dumps(body).encode(), headers)
        with urlopen(request) as response:
            return json.load(response)

    def test_local_model_selection(self):
        with patch.object(API, "installed_models", return_value=["local:test"]):
            self.assertEqual(self.request("/api/models", self.host.key)["models"], ["local:test"])
            with self.assertRaises(HTTPError):
                self.request("/api/models", self.host.key, {"model":"unavailable"})
            self.assertEqual(self.host.model, "test-model")
            self.request("/api/models", self.host.key, {"model":"local:test"})
            self.assertEqual(self.host.model, "local:test")

    def test_source_classification_and_legacy(self):
        with patch.object(self.host, "model_reply", return_value="ok"):
            self.request("/api/chat", self.host.key, {"prompt":"Desktop","origin":"computer"})
            self.host.chat(None, "Phone", origin="phone")
            self.host.chat("Phone", "Follow up", origin="computer")
        chats = self.host.history()["conversations"]
        self.assertEqual(chats["Desktop"][0]["origin"], "computer")
        self.assertEqual(chats["Phone"][0]["origin"], "phone")
        self.assertNotIn("origin", chats["Existing"][0])

    def test_bad_history_preserved(self):
        self.host.data_file.write_text("{bad")
        with patch.object(self.host, "model_reply", return_value="ok"):
            with self.assertRaisesRegex(ValueError,"preserved"):
                self.host.chat(None, "Hello")
        self.assertEqual(self.host.data_file.read_text(), "{bad")

    def test_authentication_and_existing_history(self):
        for key in (None, "wrong"):
            with self.assertRaises(HTTPError) as error:
                self.request("/api/history", key)
            self.assertEqual(error.exception.code, 401)
            error.exception.close()
        result = self.request("/api/history", self.host.key)
        self.assertEqual(result["conversations"]["Existing"][0]["text"], "Hello")

    def test_screen_and_input_are_off_until_enabled_on_the_host(self):
        for route, body in (("/api/screen", None), ("/api/input", {"action": "click"})):
            with self.assertRaises(HTTPError) as error:
                self.request(route, self.host.key, body)
            self.assertEqual(error.exception.code, 403)
            error.exception.close()

    def test_follow_up_is_saved_to_existing_chat(self):
        with patch("host.urlopen") as model:
            model.return_value.__enter__.return_value.read.return_value = '{"message":{"content":"Here’s the reply."}}'
            result = self.request("/api/chat", self.host.key, {"title": "Existing", "prompt": "Follow up"})
            self.assertEqual(result["title"], "Existing")
        saved = self.request("/api/history", self.host.key)["conversations"]["Existing"]
        self.assertEqual([turn["text"] for turn in saved], ["Hello", "Follow up", "Here’s the reply."])

    def test_model_request_wakes_ollama_and_retries_once(self):
        reply = MagicMock()
        reply.__enter__.return_value.read.return_value = b'{"message":{"content":"Omi is ready."}}'
        with patch.object(self.host, "start_ollama", return_value=True) as start, \
             patch("host.urlopen", side_effect=[URLError("stopped"), reply]) as request:
            self.assertEqual(self.host.model_reply([{"role": "user", "content": "hello"}]), "Omi is ready.")
        start.assert_called_once_with()
        self.assertEqual(request.call_count, 2)

    def test_model_request_explains_when_ollama_cannot_start(self):
        with patch.object(self.host, "start_ollama", return_value=False):
            with patch("host.urlopen", side_effect=URLError("stopped")):
                with self.assertRaisesRegex(ValueError, "Ollama isn’t responding on this computer"):
                    self.host.model_reply([{"role": "user", "content": "hello"}])

    def test_workspace_modes_follow_host_permissions(self):
        self.host.workspace = Path(self.directory.name)
        denied = self.request("/api/status", self.host.key)
        self.assertEqual(denied["modes"], ["Ask", "Plan"])
        with self.assertRaises(HTTPError) as error:
            self.request("/api/chat", self.host.key, {"mode": "Code", "prompt": "Create a file"})
        self.assertEqual(error.exception.code, 403)
        error.exception.close()
        self.host.allow_code = True
        self.assertIn("Code", self.request("/api/status", self.host.key)["modes"])
        with patch("host.subprocess.Popen") as runner:
            runner.return_value.returncode = 0
            runner.return_value.communicate.return_value = ('{"text":"Workspace reply"}', "")
            for ui_mode, agent_mode in (("Plan", "companion-plan"), ("Code", "companion-code")):
                response = self.request("/api/chat", self.host.key, {"mode": ui_mode, "prompt": "Work on the project"})
                self.assertEqual(response["text"], "Workspace reply")
                self.assertEqual(runner.call_args.args[0][2:], [agent_mode, str(self.host.workspace), "test-model"])
                self.assertEqual(json.loads(runner.return_value.communicate.call_args.args[0])["prompt"], "Work on the project")

    def test_typing_is_bound_to_current_chat_and_cleared(self):
        import time
        with self.assertRaises(PermissionError):
            self.host.mac_draft()
        root = Path(self.directory.name)
        self.host.activity_file = root / "activity.json"
        active = dict(screen="chat", channel="first", title=None, draft="hello", query="", revision=1)
        self.host.phone_activity(active)
        reply = root / "mac-draft.json"
        reply.write_text(json.dumps(dict(channel="first", text="reply", created=time.time())))
        self.assertEqual(self.host.mac_draft()["text"], "reply")
        self.host.phone_activity({**active, "channel": "second", "revision": 2})
        self.assertEqual(self.host.mac_draft(), {})
        self.host.phone_activity({**active, "screen": "disconnected", "revision": 3})
        self.assertFalse(reply.exists())
        self.assertEqual(self.host.mac_draft(), {})

    def test_disconnect_revokes_screen_and_history(self):
        api = API.__new__(API)
        api.server = Mock(host=self.host, pairing=True)
        self.host.screen = True
        self.assertTrue(api.action("/api/disconnect", {})["ok"])
        self.assertFalse(self.host.screen)
        for path in ["/api/status", "/api/history", "/api/screen", "/api/mac-draft"]:
            with self.assertRaises(PermissionError):
                api.action(path, None)

    def test_phone_activity_keeps_latest_draft_and_clears_on_disconnect(self):
        activity = Path(self.directory.name) / "activity.json"
        self.host.activity_file = activity
        newer = {"screen": "chat", "title": "Existing", "draft": "hi", "query": "", "revision": 2}
        self.host.phone_activity(newer)
        self.host.phone_activity({**newer, "draft": "h", "revision": 1})
        self.assertEqual(json.loads(activity.read_text())["draft"], "hi")
        self.host.phone_activity({**newer, "screen": "disconnected", "revision": 3})
        self.assertFalse(activity.exists())
