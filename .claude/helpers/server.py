#!/usr/bin/env python3
"""Helper-agents MCP server (stdio, stdlib only).

Exposes helper models behind one OpenAI-compatible base URL to Claude Code.
Each agent has its own model id and its own API key (read from an env var).

Config:  .claude/helpers/agents.json
Env:     HELPER_BASE_URL  e.g. https://example.com/v1
         <AGENT>_API_KEY  per agent, as named in agents.json ("key_env")
"""
import json
import os
import ssl
import sys
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(HERE, "agents.json")
PROTOCOL_VERSION = "2024-11-05"
DEFAULT_TIMEOUT = int(os.environ.get("HELPER_TIMEOUT", "300"))
# Cost guards: paid APIs, so keep requests small.
MAX_TASK_CHARS = int(os.environ.get("HELPER_MAX_TASK_CHARS", "16000"))   # ~4k tokens of input
DEFAULT_MAX_TOKENS = int(os.environ.get("HELPER_DEFAULT_MAX_TOKENS", "2048"))
MAX_OUTPUT_TOKENS = int(os.environ.get("HELPER_MAX_OUTPUT_TOKENS", "8000"))
# Thinking level: low by default; raised per task only when the owner asks (medium/high).
EFFORTS = ("none", "low", "medium", "high")
DEFAULT_EFFORT = os.environ.get("HELPER_DEFAULT_EFFORT", "low").strip().lower()
USAGE = {}  # per-agent totals for this session: calls, in, out


def load_agents():
    with open(CONFIG_PATH, encoding="utf-8") as f:
        data = json.load(f)
    return {name.lower(): {"name": name, **cfg} for name, cfg in data["agents"].items()}


def endpoint():
    base = os.environ.get("HELPER_BASE_URL", "").strip().rstrip("/")
    if not base:
        raise RuntimeError("HELPER_BASE_URL is not set in the environment.")
    if base.endswith("/chat/completions"):
        return base
    return base + "/chat/completions"


def ssl_context():
    cafile = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    if cafile and os.path.exists(cafile):
        return ssl.create_default_context(cafile=cafile)
    return ssl.create_default_context()


def call_agent(agent_name, task, system=None, max_tokens=None, temperature=None, effort=None):
    agents = load_agents()
    agent = agents.get(agent_name.strip().lower())
    if not agent:
        raise RuntimeError(
            f"Unknown agent '{agent_name}'. Available: {', '.join(a['name'] for a in agents.values())}"
        )
    key = os.environ.get(agent["key_env"], "").strip()
    if not key:
        raise RuntimeError(f"{agent['key_env']} is not set in the environment.")

    total_chars = len(task) + len(system or "")
    if total_chars > MAX_TASK_CHARS:
        raise RuntimeError(
            f"Task is {total_chars} chars; limit is {MAX_TASK_CHARS}. Send only the relevant "
            "functions/lines and requirements, not whole files or the repo."
        )

    messages = []
    sys_prompt = system or agent.get("system")
    if sys_prompt:
        messages.append({"role": "system", "content": sys_prompt})
    messages.append({"role": "user", "content": task})

    body = {"model": agent["model"], "messages": messages}
    body["max_tokens"] = min(int(max_tokens or agent.get("max_tokens") or DEFAULT_MAX_TOKENS), MAX_OUTPUT_TOKENS)
    if temperature is not None:
        body["temperature"] = float(temperature)
    level = str(effort or agent.get("effort") or DEFAULT_EFFORT).strip().lower()
    if level not in EFFORTS:
        raise RuntimeError(f"Unknown effort '{level}'. Use one of: {', '.join(EFFORTS)}")
    body["reasoning_effort"] = level

    def post(payload):
        req = urllib.request.Request(
            endpoint(),
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=DEFAULT_TIMEOUT, context=ssl_context()) as resp:
            return json.loads(resp.read().decode("utf-8"))

    try:
        try:
            data = post(body)
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:2000]
            # Model does not accept reasoning_effort: retry once without it.
            if e.code in (400, 422) and "reasoning" in detail.lower():
                body.pop("reasoning_effort", None)
                level = "n/a"
                data = post(body)
            else:
                raise RuntimeError(f"HTTP {e.code} from helper endpoint: {detail}")
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:2000]
        raise RuntimeError(f"HTTP {e.code} from helper endpoint: {detail}")
    except urllib.error.URLError as e:
        raise RuntimeError(f"Could not reach helper endpoint: {e.reason}")

    choice = (data.get("choices") or [{}])[0]
    content = (choice.get("message") or {}).get("content") or ""
    usage = data.get("usage") or {}
    u = USAGE.setdefault(agent["name"], {"calls": 0, "in": 0, "out": 0})
    u["calls"] += 1
    u["in"] += int(usage.get("prompt_tokens") or 0)
    u["out"] += int(usage.get("completion_tokens") or 0)
    meta = (
        f"[{agent['name']} · {agent['model']} · effort={level} · "
        f"in={usage.get('prompt_tokens', '?')} out={usage.get('completion_tokens', '?')} · "
        f"finish={choice.get('finish_reason', '?')}]"
    )
    return f"{meta}\n\n{content}"


TOOLS = [
    {
        "name": "ask_helper",
        "description": (
            "Delegate a self-contained task to a named helper model (cheaper than doing it yourself). "
            "The helper cannot see files or the conversation. These are PAID APIs: send only the minimal "
            "relevant snippets (specific functions/lines, signatures, error text), never whole files or the repo. "
            "Review its answer before using it."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "agent": {"type": "string", "description": "Helper name, e.g. Kimi, Astra, DeepSeek, GLM."},
                "task": {"type": "string", "description": "Full task with all context the helper needs."},
                "system": {"type": "string", "description": "Optional system prompt override."},
                "max_tokens": {"type": "integer", "description": "Output token limit (default 2048, max 8000). Keep it as small as the task allows."},
                "temperature": {"type": "number", "description": "Optional sampling temperature."},
                "effort": {"type": "string", "enum": list(EFFORTS),
                           "description": "Thinking level (reasoning_effort). Default low; use medium/high only when the owner asks for it."},
            },
            "required": ["agent", "task"],
        },
    },
    {
        "name": "list_helpers",
        "description": "List configured helper agents, their models and whether their API key is set.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]


def list_helpers():
    lines = [f"base_url set: {'yes' if os.environ.get('HELPER_BASE_URL') else 'NO'}"]
    for a in load_agents().values():
        ok = "yes" if os.environ.get(a["key_env"]) else "NO"
        lines.append(f"- {a['name']}: model={a['model']} key({a['key_env']}) set: {ok} — {a.get('role', '')}")
    lines.append(f"limits: task<={MAX_TASK_CHARS} chars, output<={MAX_OUTPUT_TOKENS} tokens (default {DEFAULT_MAX_TOKENS}), effort default: {DEFAULT_EFFORT}")
    if USAGE:
        lines.append("usage this session: " + "; ".join(
            f"{n}: {u['calls']} calls, in={u['in']} out={u['out']} tokens" for n, u in USAGE.items()))
    return "\n".join(lines)


def handle(msg):
    method = msg.get("method")
    params = msg.get("params") or {}
    if method == "initialize":
        return {
            "protocolVersion": params.get("protocolVersion", PROTOCOL_VERSION),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "helpers", "version": "1.0.0"},
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        try:
            if name == "ask_helper":
                text = call_agent(
                    args.get("agent", ""), args.get("task", ""),
                    args.get("system"), args.get("max_tokens"), args.get("temperature"),
                    args.get("effort"),
                )
            elif name == "list_helpers":
                text = list_helpers()
            else:
                raise RuntimeError(f"Unknown tool {name}")
            return {"content": [{"type": "text", "text": text}]}
        except Exception as e:  # report as tool error, keep server alive
            return {"content": [{"type": "text", "text": f"Error: {e}"}], "isError": True}
    raise KeyError(method)


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        if "id" not in msg:  # notification
            continue
        try:
            reply = {"jsonrpc": "2.0", "id": msg["id"], "result": handle(msg)}
        except KeyError:
            reply = {"jsonrpc": "2.0", "id": msg["id"],
                     "error": {"code": -32601, "message": f"Method not found: {msg.get('method')}"}}
        except Exception as e:
            reply = {"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32603, "message": str(e)}}
        sys.stdout.write(json.dumps(reply) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
