import unittest
from unittest.mock import patch

from omi_opensky_runner import (
    NativeExecutor,
    _app_name_matches,
    _frontmost_app_name,
    _initial_target_app,
    _quick_desktop_task,
)


class QuickDesktopTaskTests(unittest.TestCase):
    def test_opens_named_apps_without_rewriting_the_name(self):
        self.assertEqual(_quick_desktop_task("Open Safari"), ("Safari", None))
        self.assertEqual(_quick_desktop_task("Please launch Calculator"), ("Calculator", None))

    def test_short_browser_searches_keep_the_user_query(self):
        self.assertEqual(
            _quick_desktop_task("open Safari and search for cafes in Bengaluru"),
            ("Safari", "cafes in Bengaluru"),
        )
        self.assertEqual(
            _quick_desktop_task("search for cats in Safari"),
            ("Safari", "cats"),
        )
        self.assertEqual(
            _quick_desktop_task("Open Chrome, search for Omi desktop control"),
            ("Google Chrome", "Omi desktop control"),
        )

    def test_compound_or_non_app_requests_stay_with_the_agent(self):
        self.assertIsNone(_quick_desktop_task("Open Downloads folder"))
        self.assertIsNone(_quick_desktop_task("Open Safari and play music on YouTube"))
        self.assertIsNone(_quick_desktop_task("Open Calculator and add 2 + 2"))

    def test_compound_tasks_preopen_the_explicit_first_app_and_verify_aliases(self):
        self.assertEqual(_initial_target_app("Open Safari and play lo-fi music on YouTube"), "Safari")
        self.assertEqual(_initial_target_app("In Calculator, calculate 7 times 8"), "Calculator")
        self.assertIsNone(_initial_target_app("Open any app"))
        self.assertTrue(_app_name_matches("Chrome", "Google Chrome"))
        self.assertTrue(_app_name_matches("TextEdit", "TextEdit"))
        self.assertFalse(_app_name_matches("Safari", "Omi"))

    @patch("omi_opensky_runner.subprocess.run")
    def test_frontmost_app_parser_accepts_current_lsappinfo_format(self, run):
        run.side_effect = [
            type("Result", (), {"stdout": "ASN:0x0-0x22d22d:"})(),
            type("Result", (), {"stdout": '"Calculator" ASN:0x0-0x22d22d: (in front)'})(),
        ]
        self.assertEqual(_frontmost_app_name(), "Calculator")

    def test_native_executor_sends_typed_text_through_the_omi_bridge(self):
        import omi_opensky_runner as runner

        previous = runner._protocol_output
        requests = []
        runner._protocol_output = None
        executor = NativeExecutor()
        try:
            def reply(kind, **values):
                requests.append({"type": kind, **values})
                executor.resolve({"type": "native_result", "id": values["id"], "ok": True})

            with patch.object(runner, "emit", side_effect=reply):
                executor.type_text("paste into TextEdit")
            self.assertEqual(requests[0]["type"], "native_action")
            self.assertEqual(requests[0]["action"], "type_text")
            self.assertEqual(requests[0]["args"]["text"], "paste into TextEdit")
        finally:
            runner._protocol_output = previous


if __name__ == "__main__":
    unittest.main()
