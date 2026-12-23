"""Exercise the optional desktop client without editor credentials or a remote model."""
import json
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path


CLIENT = Path(__file__).resolve().parents[1] / "adapters" / "client.py"
TOKEN = "a" * 43


class Handler(BaseHTTPRequestHandler):
    """Capture the exact bytes an editor would send to a local Live host."""

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.events.append((self.path, self.headers["Authorization"], body))
        if self.path.startswith("/mcp?") and "id" not in body:
            self.send_response(202)
            self.end_headers()
            return
        self.send_response(self.server.status)
        self.send_header("Location", "/unexpected")
        self.end_headers()
        self.wfile.write(json.dumps(self.server.reply).encode())

    def log_message(self, *_):
        pass


class DesktopHook(unittest.TestCase):
    """The command only forwards the current public text and identifiers."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.invite = Path(temp.name) / "private invite.txt"
        server = self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.addCleanup(server.server_close)
        self.origin = f"http://127.0.0.1:{server.server_port}/"
        self.invite.write_text(self.origin + "#" + TOKEN + "\n", encoding="utf-8-sig")
        server.events = []
        server.status = 200
        server.reply = {}
        thread = threading.Thread(target=server.serve_forever, args=(0.02,))
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)

    def run_client(self, mode, *events):
        command = [sys.executable, "-I", "-B", "-S", str(CLIENT), mode, "Claude Code", str(self.invite), "5000"]
        data = "\n".join(json.dumps(event, ensure_ascii=False) for event in events)
        return subprocess.run(command, input=data.encode(),
                              capture_output=True, timeout=15, check=False)

    def invoke(self, **event):
        return self.run_client("hook", event)

    def test_hooks_only_forward_event_metadata(self):
        common = dict(session_id="two", turn_id=17)
        local = dict(cwd="private", transcript_path="private", reasoning="private", tool_input="private")
        self.server.reply = {"hookSpecificOutput": {"hookEventName": "UserPromptSubmit",
                                                     "additionalContext": "另一端的公开消息"}}
        prompt = dict(**common, hook_event_name="UserPromptSubmit", prompt="请续写。")
        first = self.invoke(**prompt, **local, last_assistant_message="private")
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(json.loads(first.stdout), self.server.reply)
        self.server.reply = {}
        stop = dict(**common, hook_event_name="Stop", last_assistant_message="门铃响了。")
        last = self.invoke(**stop, **local, prompt="private")
        self.assertEqual(last.returncode, 0, last.stderr)
        self.assertEqual(json.loads(last.stdout), {})
        self.assertEqual(self.server.events,
                         [("/hook?client=Claude%20Code", "Bearer " + TOKEN, data) for data in (dict(**common, hook_event_name="UserPromptSubmit"),
                                                                               dict(**common, hook_event_name="Stop"))])

    def test_redirect_and_invalid_invitation_do_not_send_credentials_elsewhere(self):
        self.server.status = 302
        self.server.reply = {"error": TOKEN}
        event = dict(hook_event_name="Stop", session_id="s", last_assistant_message="private")
        failed = [self.invoke(**event)]
        self.invite.write_text(self.origin + "wrong#" + TOKEN, encoding="utf-8")
        failed.append(self.invoke(**event))
        self.assertEqual(len(self.server.events), 1)
        for result in failed:
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, b"")
            self.assertEqual(result.stderr.strip(), b"Live could not sync this event. Continue locally.")

    def test_non_public_events_are_rejected_locally(self):
        result = self.invoke(hook_event_name="PreToolUse", session_id="s", tool_input="private")
        self.assertNotEqual(result.returncode, 0)
        nested = self.invoke(hook_event_name="UserPromptSubmit", session_id="s", prompt={"cwd": "private"})
        self.assertNotEqual(nested.returncode, 0)
        self.assertEqual(self.server.events, [])

    def test_mcp_notifications_do_not_emit_stdio_responses(self):
        events = [{"jsonrpc": "2.0", "method": "notifications/initialized"},
                  {"jsonrpc": "2.0", "method": "tools/list", "id": 1}]
        self.server.reply = {"jsonrpc": "2.0", "result": {"tools": []}, "id": 1}
        process = self.run_client("mcp", *events)
        self.assertEqual(process.returncode, 0, process.stderr)
        self.assertEqual(json.loads(process.stdout), self.server.reply)
        self.assertEqual(self.server.events,
                         [("/mcp?client=Claude%20Code", "Bearer " + TOKEN, event) for event in events])
