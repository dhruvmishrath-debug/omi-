import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import myagent


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def test_rejects_paths_outside_workspace(self):
        workspace = myagent.Workspace(str(self.root), "auto")
        with self.assertRaisesRegex(ValueError, "outside"):
            workspace.path("../outside.txt")

    def test_rejects_credentials_and_hidden_configuration(self):
        workspace = myagent.Workspace(str(self.root), "auto")
        for path in (".env", ".env.local", ".aws/credentials", ".codex/config.toml"):
            with self.subTest(path=path), self.assertRaisesRegex(ValueError, "Protected"):
                workspace.path(path)

    def test_rejects_symlink_escape(self):
        outside = Path(self.temp.name).parent / (Path(self.temp.name).name + "-outside")
        outside.write_text("private")
        link = self.root / "escape"
        link.symlink_to(outside)
        try:
            with self.assertRaisesRegex(ValueError, "outside"):
                myagent.Workspace(str(self.root), "auto").path("escape")
        finally:
            outside.unlink(missing_ok=True)

    def test_plan_mode_rejects_mutations_and_shell(self):
        workspace = myagent.Workspace(str(self.root), "plan")
        with self.assertRaisesRegex(ValueError, "read-only"):
            workspace.execute("write_file", {"path": "x.txt", "content": "x"})
        with self.assertRaisesRegex(ValueError, "read-only"):
            workspace.execute("execute_terminal", {"command": "touch x"})

    def test_companion_modes_scope_tools_and_writes(self):
        plan = myagent.Workspace(self.root, "companion-plan")
        code = myagent.Workspace(self.root, "companion-code")
        args = {"path": "src/notes.txt", "content": "notes"}
        with self.assertRaises(ValueError):
            plan.execute("write_file", args)
        with self.assertRaises(ValueError):
            code.execute("write_file", {**args, "path": "../notes.txt"})
        for tool in ("delete_file", "execute_terminal", "run_tests", "git_status"):
            with self.assertRaises(ValueError):
                code.execute(tool, {})
        self.assertEqual(code.execute("write_file", args), "File saved")
        self.assertEqual(plan.execute("read_file", {"path": args["path"]}), "notes")

    def test_auto_mode_shows_diff_and_requires_edit_approval(self):
        target = self.root / "notes.txt"
        target.write_text("before\n")
        workspace = myagent.Workspace(str(self.root), "auto")
        with patch.object(myagent, "confirm", return_value=True), patch("builtins.print") as output:
            result = workspace.execute("edit_file", {"path": "notes.txt", "old": "before", "new": "after"})
        self.assertEqual(result, "File saved")
        self.assertEqual(target.read_text(), "after\n")
        self.assertIn("-before", "".join(str(call) for call in output.call_args_list))

    def test_noninteractive_actions_are_denied_by_default(self):
        with patch.object(myagent, "APPROVED", False), patch.object(myagent.sys.stdin, "isatty", return_value=False):
            self.assertFalse(myagent.confirm("Run?"))

    def test_yes_approves_noninteractive_actions(self):
        # The Omi app passes --yes only after its own approval dialog.
        with patch.object(myagent, "APPROVED", True), patch.object(myagent.sys.stdin, "isatty", return_value=False):
            self.assertTrue(myagent.confirm("Run?"))

    def test_free_and_byok_providers_are_registered(self):
        # Free local providers need no credential variable.
        for name in ("ollama", "llamacpp"):
            self.assertEqual(myagent.PROVIDERS[name][1], "")
        # Famous cloud models are available when the user adds their own key.
        self.assertEqual(myagent.PROVIDERS["openai"][1], "OPENAI_API_KEY")
        self.assertEqual(myagent.PROVIDERS["anthropic"][1], "ANTHROPIC_API_KEY")
        self.assertEqual(myagent.PROVIDERS["grok"][1], "XAI_API_KEY")
        self.assertEqual(myagent.PROVIDERS["nvidia"][1], "NVIDIA_API_KEY")
        self.assertEqual(myagent.PROVIDERS["opencode-console"][1], "OPENCODE_API_KEY")

    def test_anthropic_base_url_gets_v1_suffix(self):
        config = {"provider": "anthropic", "base_url": "https://api.anthropic.com"}
        self.assertEqual(myagent.provider_base_url(config), "https://api.anthropic.com/v1")
        config["base_url"] = "https://api.anthropic.com/v1/"
        self.assertEqual(myagent.provider_base_url(config), "https://api.anthropic.com/v1")

    def test_available_models_never_raises_without_server(self):
        found, hint = myagent.available_models({"provider": "ollama"})
        # With Ollama running, found may be non-empty; without it, hint explains.
        self.assertIsInstance(found, list)
        self.assertIsInstance(hint, str)


if __name__ == "__main__":
    unittest.main()
