#!/usr/bin/env python3
"""lead-chats.py --names maestro,workflow [--agent-list FILE] [--proc DIR] [--now EPOCH] [--any-uid]

Would restarting orca-serve now hurt a lead chat or a Claude chat's timers? (deploy.sh asks this
before it stops the service; see UPDATE-RUNBOOK section 7, "Lead chats".) Prints one line per
reason and exits 0 (none), 1 (some), 2 (cannot tell: agent list unavailable).

Definitions (orca serve on Linux, where chat providers run under the service and end with it):
  provider of a chat   a running process of this user whose environment has
                       ORCA_AGENT_SESSION_ID=<the chat's orcaSessionId> (Orca sets it on every
                       structured chat child: runtime/agent-session/environment/structured-session-child-env.ts)
  lead chat alive      `orca-ide agent list` has a chat whose title equals one of --names (any
                       case) AND that chat has a provider process: a restart ends that process
  Claude timer/loop    a chat whose provider is `claude` and whose own transcript
                       (<CLAUDE_CONFIG_DIR or ~/.claude>/projects/*/<--resume id>.jsonl), counting
                       only tool calls made since that process started, has more CronCreate than
                       CronDelete calls (a live session cron), or a last ScheduleWakeup without
                       stop whose wake-up time has not passed (a /loop waiting to fire). These
                       live inside the provider process and are lost with it.
Only names, pids and counts are printed; never message text or environment values.
"""
import argparse, glob, json, os, re, subprocess, sys, time
from datetime import datetime, timezone

TOOL_RE = re.compile(r'"name":\s*"(CronCreate|CronDelete|ScheduleWakeup)"')


def agent_chats(path):
    if path:
        data = json.load(open(path))
    else:
        r = subprocess.run([os.environ.get("OVH_ORCA_CLI", "orca-ide"), "agent", "list", "--json"],
                           capture_output=True, text=True, timeout=30)
        data = json.loads(r.stdout)
    if not data.get("ok"):
        raise ValueError("agent list not ok")
    return [a for a in data["result"]["agents"] if a.get("kind") == "chat" and a.get("orcaSessionId")]


def boot_time(proc):
    for line in open(os.path.join(proc, "stat")):
        if line.startswith("btime "):
            return int(line.split()[1])
    return 0


def providers(proc, any_uid):
    """{orca session id: {pid, comm, args, env (only the two variables we use), start}}"""
    out = {}
    btime, hz = boot_time(proc), os.sysconf("SC_CLK_TCK")
    for pid in os.listdir(proc):
        if not pid.isdigit():
            continue
        d = os.path.join(proc, pid)
        try:
            if not any_uid and os.stat(d).st_uid != os.getuid():
                continue
            env = {}
            for kv in open(os.path.join(d, "environ"), "rb").read().split(b"\0"):
                k, _, v = kv.partition(b"=")
                if k in (b"ORCA_AGENT_SESSION_ID", b"CLAUDE_CONFIG_DIR"):
                    env[k.decode()] = v.decode(errors="replace")
            sid = env.get("ORCA_AGENT_SESSION_ID")
            if not sid:
                continue
            comm = open(os.path.join(d, "comm")).read().strip()
            args = [a.decode(errors="replace") for a in open(os.path.join(d, "cmdline"), "rb").read().split(b"\0") if a]
            stat = open(os.path.join(d, "stat")).read()
            start = btime + int(stat[stat.rindex(")") + 2:].split()[19]) / hz
        except (OSError, ValueError, IndexError):
            continue
        # One chat can have helpers with the same id; keep the provider itself (claude/codex) first.
        if sid not in out or comm in ("claude", "codex"):
            out[sid] = {"pid": int(pid), "comm": comm, "args": args, "env": env, "start": start}
    return out


def resume_id(args):
    for i, a in enumerate(args):
        for flag in ("--resume", "--session-id"):
            if a.startswith(flag + "="):
                return a.split("=", 1)[1]
            if a == flag and i + 1 < len(args):
                return args[i + 1]
    return None


def epoch(ts):
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return None


def timers(p, now):
    """(live cron count, pending loop wake-up epoch or None) of a claude provider."""
    rid = resume_id(p["args"])
    if not rid:
        return 0, None
    cfg = p["env"].get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    crons, wake = 0, None
    for path in glob.glob(os.path.join(cfg, "projects", "*", rid + ".jsonl")):
        with open(path, errors="replace") as f:
            for line in f:
                if '"tool_use"' not in line or not TOOL_RE.search(line):
                    continue
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                t = epoch(e.get("timestamp"))
                if t is None or t < p["start"]:
                    continue
                for c in (e.get("message") or {}).get("content") or []:
                    if not isinstance(c, dict) or c.get("type") != "tool_use":
                        continue
                    name, inp = c.get("name"), c.get("input") or {}
                    if name == "CronCreate":
                        crons += 1
                    elif name == "CronDelete":
                        crons = max(0, crons - 1)
                    elif name == "ScheduleWakeup":
                        wake = None if inp.get("stop") else t + float(inp.get("delaySeconds") or 0)
    if wake is not None and wake < now - 120:
        wake = None
    return crons, wake


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--names", default="")
    ap.add_argument("--agent-list")
    ap.add_argument("--proc", default="/proc")
    ap.add_argument("--now", type=float, default=None)
    ap.add_argument("--any-uid", action="store_true")
    a = ap.parse_args()
    names = {n.strip().casefold() for n in a.names.split(",") if n.strip()}
    now = a.now if a.now is not None else time.time()
    try:
        chats = agent_chats(a.agent_list)
    except Exception as e:  # noqa: BLE001 - any failure means we cannot tell
        print(f"cannot tell: agent list unavailable ({type(e).__name__})")
        return 2
    procs = providers(a.proc, a.any_uid)
    reasons = []
    for c in chats:
        title = (c.get("title") or "").strip()
        p = procs.get(c["orcaSessionId"])
        if not p:
            continue
        if title.casefold() in names:
            reasons.append(f"lead chat '{title}' alive: {c.get('agent') or p['comm']} pid {p['pid']}")
        if p["comm"] == "claude":
            crons, wake = timers(p, now)
            if crons:
                reasons.append(f"claude chat '{title}' has {crons} live session cron(s)")
            if wake is not None:
                at = datetime.fromtimestamp(wake, timezone.utc).strftime("%H:%M UTC")
                reasons.append(f"claude chat '{title}' has a loop wake-up pending at {at}")
    for r in reasons:
        print(r)
    return 1 if reasons else 0


if __name__ == "__main__":
    sys.exit(main())
