#!/usr/bin/env python3
"""Posts Overhedge releases to the team's Slack channel, and deploy outcomes as thread replies.

  slack-notify.py release <tag> [--summary FILE] [--dry-run] [--update]
      One card per release: what's new (3-5 user-facing bullets), when servers update, Mac
      download + install guide, link to the full release. Bullets come from --summary (lines
      starting with "- "), else from the release notes' own bullets. Remembers the message so
      deploy outcomes can reply under it. Called at the end of release.sh. --update re-renders an
      already posted card in place (chat.update) instead of posting a new one.
  slack-notify.py notify <subject>      (body on stdin)
      The update.conf NOTIFY_CMD hook. Deploy outcomes ("deployed", "deferred", "FAILED",
      "refused") of a release posted here become a reply in that release's thread; anything
      else is ignored.

Credentials: the one shared release bot for all products, ~/.config/release-bot/slack.env (mode 600)
with SLACK_BOT_TOKEN=xoxb-... and SLACK_CHANNEL=<channel id> (override the path with
RELEASE_BOT_ENV). Missing file -> does nothing (exit 0). The token is never printed.
"""
import json, os, re, subprocess, sys, urllib.request

HOME = os.path.expanduser("~/overhedge-build")
ENV = os.environ.get("RELEASE_BOT_ENV") or os.path.expanduser("~/.config/release-bot/slack.env")
THREADS = os.path.join(HOME, "state/slack")
REPO = "ferbiy/orca-overhedge"
GUIDE = f"https://github.com/{REPO}/blob/overhedge/main/docs/overhedge/install/macos.md"
VERSION_RE = re.compile(r"(\d+\.\d+\.\d+)\+overhedge\.(\d+)\.g([0-9a-f]+)")


def creds():
    if not os.path.exists(ENV):
        return None
    vals = {}
    for line in open(ENV):
        k, _, v = line.strip().partition("=")
        vals[k] = v.strip().strip('"')
    if not vals.get("SLACK_BOT_TOKEN") or not vals.get("SLACK_CHANNEL"):
        return None
    return vals


def post(c, payload, method="chat.postMessage"):
    payload = dict(payload, channel=c["SLACK_CHANNEL"], unfurl_links=False, unfurl_media=False)
    req = urllib.request.Request(
        f"https://slack.com/api/{method}",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json; charset=utf-8",
                 "Authorization": "Bearer " + c["SLACK_BOT_TOKEN"]})
    with urllib.request.urlopen(req, timeout=30) as r:
        res = json.load(r)
    if not res.get("ok"):
        sys.exit(f"slack: {res.get('error', 'unknown error')}")
    return res


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def md_to_slack(s):
    s = esc(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"*\1*", s)
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"<\2|\1>", s)
    return s


def bullets(text, limit=5):
    out = []
    for line in text.splitlines():
        if line.startswith("- "):
            b = line[2:].strip()
            out.append(b if len(b) <= 180 else b[:177].rstrip() + "…")
        elif out and line.startswith("#"):
            break
    return out[:limit]


def release(tag, summary, dry, update=False):
    info = json.loads(subprocess.run(
        ["gh", "release", "view", tag, "-R", REPO, "--json", "body,url,assets"],
        check=True, capture_output=True, text=True).stdout)
    m = VERSION_RE.search(" ".join(a["name"] for a in info["assets"]))
    ver, build = (m.group(1), m.group(2)) if m else (tag, "?")
    items = bullets(open(summary).read()) if summary else bullets(info["body"].split("## Install")[0])
    mac = next((a for a in info["assets"] if a["name"].endswith("mac-arm64.zip")), None)
    mac_line = f"*Mac:* <{mac['url']}|Download .zip>  ·  <{GUIDE}|How to install>" if mac else f"*Mac:* no build this time  ·  <{GUIDE}|How to install>"
    text = "\n".join([
        f":rocket: *Orca Overhedge {ver} · build {build}*",
        "",
        "*What's new*",
        *[f"• {md_to_slack(b)}" for b in items],
        "",
        "*Servers:* update automatically tonight (02:00–06:00), when no chat is busy. Updates follow in this thread.",
        mac_line,
        "",
        f"<{info['url']}|Full release notes>",
    ])
    payload = {"text": f"Orca Overhedge {ver} · build {build}",
               # The divider closes each card so consecutive releases don't run together in the channel.
               "blocks": [{"type": "section", "text": {"type": "mrkdwn", "text": text}},
                          {"type": "divider"}]}
    if dry:
        print(json.dumps(payload, indent=2, ensure_ascii=False))
        return
    c = creds()
    if not c:
        print(f"slack: not configured ({ENV}), skipped")
        return
    if update:
        t = json.load(open(os.path.join(THREADS, f"build-{build}.json")))
        res = post(c, dict(payload, ts=t["ts"]), method="chat.update")
        print(f"slack: updated {tag}")
        return
    res = post(c, payload)
    os.makedirs(THREADS, exist_ok=True)
    with open(os.path.join(THREADS, f"build-{build}.json"), "w") as f:
        json.dump({"tag": tag, "ts": res["ts"], "channel": res["channel"]}, f)
    print(f"slack: posted {tag}")


def notify(subject, body):
    if "deploy" not in subject.lower():
        return
    m = VERSION_RE.search(subject) or VERSION_RE.search(body)
    if not m:
        return
    thread = os.path.join(THREADS, f"build-{m.group(2)}.json")
    c = creds()
    if not c or not os.path.exists(thread):
        return
    t = json.load(open(thread))
    host = (re.search(r"\[([^\]]+)\]", subject) or [None, "server"])[1]
    s = subject.split(": ", 1)[-1]
    if s.startswith("deployed"):
        msg = f":white_check_mark: *{host}* is now on build {m.group(2)}: the new features are live there."
    elif "deferred" in s:
        msg = f":hourglass_flowing_sand: *{host}*: update postponed (a chat was busy). Retrying next night."
    elif "FAILED" in s:
        msg = f":warning: *{host}*: update failed and was rolled back to the previous build. Nothing to do on your side; we're on it."
    elif "refused" in s:
        msg = f":pause_button: *{host}*: update on hold, needs a manual check."
    else:
        return
    post(c, {"text": msg, "thread_ts": t["ts"]})


def main():
    a = sys.argv[1:]
    if a[:1] == ["release"] and len(a) >= 2:
        summary = a[a.index("--summary") + 1] if "--summary" in a else None
        release(a[1], summary, "--dry-run" in a, update="--update" in a)
    elif a[:1] == ["notify"]:
        notify(a[1] if len(a) > 1 else "", sys.stdin.read())
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
