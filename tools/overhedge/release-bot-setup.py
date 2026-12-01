#!/usr/bin/env python3
"""Stdin: line 1 = bot token (xoxb-...), line 2 = channel name (without #) or channel ID (C...).
Checks the token, finds the channel, writes ~/.config/release-bot/slack.env (600). Never prints the token."""
import json, os, sys, urllib.parse, urllib.request

tok = sys.stdin.readline().strip()
ch = sys.stdin.readline().strip().lstrip("#")
if not tok.startswith("xoxb-"):
    sys.exit("Помилка: це не bot token (має починатися на xoxb-).")

def api(method, **params):
    req = urllib.request.Request(f"https://slack.com/api/{method}?" + urllib.parse.urlencode(params),
                                 headers={"Authorization": "Bearer " + tok})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

a = api("auth.test")
if not a.get("ok"):
    sys.exit(f"Помилка: Slack не прийняв токен ({a.get('error')}).")
print(f"Токен OK: бот «{a.get('user')}» у workspace «{a.get('team')}».")

cid = ch if ch[:1] in ("C", "G") and ch.upper() == ch and len(ch) >= 9 else None
if not cid:
    cursor = ""
    while True:
        r = api("conversations.list", types="public_channel", exclude_archived="true", limit=1000, cursor=cursor)
        if not r.get("ok"):
            sys.exit(f"Помилка пошуку каналу ({r.get('error')}).")
        for c in r["channels"]:
            if c["name"] == ch:
                cid = c["id"]
        cursor = r.get("response_metadata", {}).get("next_cursor", "")
        if cid or not cursor:
            break
if not cid:
    sys.exit(f"Публічний канал «{ch}» не знайдено. Якщо він приватний: запроси туди бота (/invite @Releases) і введи ID каналу (C0..., внизу в деталях каналу).")

d = os.path.expanduser("~/.config/release-bot")
os.makedirs(d, mode=0o700, exist_ok=True)
os.umask(0o077)
with open(os.path.join(d, "slack.env"), "w") as f:
    f.write(f"SLACK_BOT_TOKEN={tok}\nSLACK_CHANNEL={cid}\n")
print(f"Готово: канал #{ch} ({cid}) збережено. Можна писати Claude «готово».")
