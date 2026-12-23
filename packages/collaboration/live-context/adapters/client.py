"""Forward desktop hooks and MCP messages to one Live host using the standard library."""
import http.client
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit


def public_event(hook):
    """The host needs event identifiers only. Never forward conversation text."""
    if hook["hook_event_name"] not in ("UserPromptSubmit", "Stop"):
        raise ValueError("Unknown event")
    if hook.get("prompt") is not None and not isinstance(hook["prompt"], str):
        raise ValueError("Invalid prompt")
    fields = ("hook_event_name", "session_id", "turn_id", "stop_hook_active")
    data = {key: hook[key] for key in fields if key in hook}
    if any(value is not None and not isinstance(value, (str, int)) for value in data.values()):
        raise ValueError("Invalid hook value")
    return data


def forward(mode, client, invitation, timeout_ms):
    """Send each JSON message to the matching endpoint. The host owns MCP and hook semantics."""
    url = urlsplit(Path(invitation).read_text(encoding="utf-8-sig").strip())
    if (url.scheme not in ("http", "https") or not url.hostname or url.username is not None
            or url.path != "/" or url.query or not re.fullmatch(r"[a-zA-Z0-9_-]{43}", url.fragment)):
        raise ValueError("Invalid invitation")
    messages = {"hook": lambda: [public_event(json.load(sys.stdin.buffer))],
                "mcp": lambda: (json.loads(line) for line in sys.stdin.buffer if line.strip())}
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + url.fragment,
               "Accept": "application/json, text/event-stream"}
    transport = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection
    conn = transport(url.hostname, url.port, timeout=int(timeout_ms) / 1000)
    try:
        for data in messages[mode]():
            conn.request("POST", "/" + mode + "?client=" + quote(client, safe=""),
                         json.dumps(data, ensure_ascii=False).encode("utf-8"), headers)
            response = conn.getresponse()
            if mode == "mcp" and response.status == 202:
                response.read()
            elif response.status == 200:
                print(json.dumps(json.load(response)), flush=True)
            else:
                raise ValueError("Live unavailable")
            conn.close()
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        forward(*sys.argv[1:])
    except (OSError, ValueError, KeyError, TypeError, http.client.HTTPException):
        sys.exit("Live could not sync this event. Continue locally.")
