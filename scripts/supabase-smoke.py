#!/usr/bin/env python3
"""End-to-end check of the Supabase backend through its public API, including refusals.

Creates throwaway accounts and deletes them again. Needs DATABASE_URL (account, admin and
verification setup); no e-mail is sent.
"""
import json
import os
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import psycopg

URL = "https://wtyrfguedysnuawqgnit.supabase.co"
KEY = "sb_publishable_GPRGbQSPbSaIIPWCx9xbEQ_wx7fKDsl"
PASSWORD = "Smoke-pass-12345"
RUN = str(int(time.time()))[-7:]
passed, failed = [], []


def call(path, body=None, token=None, method="POST"):
    headers = {"apikey": KEY, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(URL + path, json.dumps(body).encode() if body is not None else None, headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read()
            return res.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read() or b"null")


def api(user, method, path, body=None):
    return call("/rest/v1/rpc/api", {"method": method, "path": path, "body": body or {}}, user and user["token"])


def check(name, result, status=200, test=lambda d: True):
    code, data = result
    ok = code == status and test(data)
    (passed if ok else failed).append(name)
    if not ok:
        print("FAIL", name, code, str(data)[:300])
    return data


def email(name):
    return f"ff-{name}-{RUN}@example.com"


def create_account(name, birth="1990-01-01"):
    """Creates a confirmed auth user in SQL (runs the real signup trigger) without sending mail."""
    db.execute(
        "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,"
        " raw_app_meta_data, raw_user_meta_data, created_at, updated_at,"
        " confirmation_token, recovery_token, email_change, email_change_token_new)"
        " values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', %s,"
        " extensions.crypt(%s, extensions.gen_salt('bf')), now(), '{\"provider\":\"email\",\"providers\":[\"email\"]}',"
        " %s, now(), now(), '', '', '', '')",
        (email(name), PASSWORD, json.dumps({"nickname": f"{name}_{RUN}", "birthDate": birth})))


def signin(name):
    return call("/auth/v1/token?grant_type=password", {"email": email(name), "password": PASSWORD})


def user(name):
    create_account(name)
    data = check(f"sign in {name}", signin(name))
    u = {"token": data["access_token"], "auth": data["user"]["id"], "name": f"{name}_{RUN}"}
    u["id"] = check(f"me {name}", api(u, "GET", "/auth/me"), 200, lambda d: d["user"]["emailVerified"])["user"]["id"]
    check(f"profile {name}", api(u, "PUT", "/fighters/me/profile", {
        "primaryDiscipline": "Boxing", "disciplines": ["Boxing"], "skillLevel": "beginner", "weightKg": 70,
        "availability": [{"day": 1, "from": "10:00", "to": "12:00"}]}))
    return u


db = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
users = []
try:
    try:
        create_account("kid", "2015-01-01")
        failed.append("under-18 signup refused")
    except psycopg.errors.RaiseException:
        passed.append("under-18 signup refused")
    check("register check refuses minors", call("/rest/v1/rpc/register_check", {"nickname": "newbie", "birth_date": "2015-01-01"}), 403)
    a, b, c = (user(n) for n in ("alpha", "bravo", "carol"))
    users = [a, b, c]

    check("no direct table read", call("/rest/v1/profiles?select=*", token=a["token"], method="GET"), 403)
    check("anonymous cannot discover", api(None, "GET", "/fighters"), 401)
    check("anonymous can list events", api(None, "GET", "/events"), 200, lambda d: d["total"] >= 1)
    check("public card hides private fields", api(a, "GET", f"/fighters/{b['id']}"), 200,
          lambda d: not {"email", "birth_date", "lat"} & set(d["fighter"]))
    check("discovery", api(a, "GET", "/fighters", {"q": b["name"]}), 200, lambda d: d["total"] == 1)
    check("matching", api(a, "GET", "/matching/candidates", {"limit": "50"}), 200,
          lambda d: any(x["fighter"]["id"] == b["id"] and x["score"]["total"] > 80 for x in d["candidates"]))
    check("non-admin refused", api(a, "GET", "/admin/reports"), 403)

    check("message before match refused", api(a, "POST", "/messages", {"recipientId": b["id"], "body": "hi"}), 403)
    invite = {"addresseeId": b["id"], "safetyAck": True}
    check("invite without safety ack refused", api(a, "POST", "/sparring/requests", {"addresseeId": b["id"]}), 400)
    rid = check("invite", api(a, "POST", "/sparring/requests", invite))["request"]["id"]
    check("duplicate invite refused", api(b, "POST", "/sparring/requests", {"addresseeId": a["id"], "safetyAck": True}), 409)
    check("requester cannot accept", api(a, "POST", f"/sparring/requests/{rid}/accept"), 403)
    check("stranger cannot accept", api(c, "POST", f"/sparring/requests/{rid}/accept"), 403)
    check("accept", api(b, "POST", f"/sparring/requests/{rid}/accept"))
    check("second accept refused", api(b, "POST", f"/sparring/requests/{rid}/accept"), 409)
    check("message", api(a, "POST", "/messages", {"recipientId": b["id"], "body": "hi"}))
    check("read chat", api(b, "GET", f"/messages/conversations/{a['id']}"), 200, lambda d: len(d["messages"]) == 1)
    check("outsider sees no chat", api(c, "GET", f"/messages/conversations/{a['id']}"), 403)
    check("notifications", api(b, "GET", "/notifications"), 200, lambda d: d["unread"] >= 2)
    match = check("matches", api(a, "GET", "/sparring/matches"))["matches"][0]["id"]
    check("outsider cannot end match", api(c, "POST", f"/sparring/matches/{match}/end"), 403)
    check("end match", api(a, "POST", f"/sparring/matches/{match}/end"))
    check("chat closed after end", api(a, "POST", "/messages", {"recipientId": b["id"], "body": "still?"}), 403)

    check("block", api(a, "POST", f"/moderation/blocks/{c['id']}"))
    check("blocked cannot see blocker", api(c, "GET", f"/fighters/{a['id']}"), 404)
    check("blocked cannot invite", api(c, "POST", "/sparring/requests", {"addresseeId": a["id"], "safetyAck": True}), 403)
    check("unblock", api(a, "POST", f"/moderation/blocks/{c['id']}/unblock"))

    event = check("create event", api(a, "POST", "/events", {
        "title": "Smoke open mat", "discipline": "Boxing", "format": "open-mat", "city": "Jakarta",
        "startsAt": "2027-06-01T10:00:00Z", "capacity": 1}))["event"]["id"]
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda u: api(u, "POST", f"/events/{event}/register"), (b, c)))
    statuses = sorted(r[1]["registration"]["status"] for r in results if r[0] == 200)
    check("concurrent registration respects capacity", (200, statuses), 200, lambda s: s == ["registered", "waitlist"])
    check("duplicate registration refused", api(b, "POST", f"/events/{event}/register"), 409)
    check("roster is organizer only", api(b, "GET", f"/events/{event}/registrations"), 403)
    check("roster", api(a, "GET", f"/events/{event}/registrations"), 200, lambda d: len(d["registrations"]) == 2)

    db.execute("update auth.users set email_confirmed_at = null where id = %s", (c["auth"],))
    check("unverified cannot invite", api(c, "POST", "/sparring/requests", {"addresseeId": b["id"], "safetyAck": True}), 403)

    slug = check("create community", api(a, "POST", "/communities", {"name": "Smoke Crew"}))["community"]["slug"]
    check("non-member cannot post", api(b, "POST", f"/communities/{slug}/threads", {"title": "Hello", "body": "x"}), 403)
    check("join", api(b, "POST", f"/communities/{slug}/join"))
    thread = check("thread", api(b, "POST", f"/communities/{slug}/threads", {"title": "Hello", "body": "x"}))["thread"]["id"]
    post = check("reply", api(a, "POST", f"/communities/threads/{thread}/posts", {"body": "yo"}))["post"]["id"]
    check("member cannot delete others' post", api(b, "DELETE", f"/communities/posts/{post}"), 403)
    check("threads", api(None, "GET", f"/communities/{slug}/threads"), 200, lambda d: d["threads"][0]["postCount"] == 1)
    check("posts", api(None, "GET", f"/communities/threads/{thread}/posts"), 200, lambda d: len(d["posts"]) == 1)

    check("report", api(b, "POST", "/moderation/reports", {"targetKind": "user", "targetId": c["id"], "reason": "spam"}))
    db.execute("update public.profiles set is_admin = true where id = %s", (a["id"],))
    report = next(r for r in check("admin list", api(a, "GET", "/admin/reports"))["reports"] if r["target_id"] == c["id"])
    check("suspend", api(a, "POST", f"/admin/reports/{report['id']}/resolve", {"action": "suspend", "days": 1}))
    check("suspended user refused", api(c, "GET", "/auth/me"), 403)
    db.execute("update public.profiles set suspended_until = null where id = %s", (c["id"],))

    db.execute("update auth.users set email_confirmed_at = now() where id = %s", (c["auth"],))
    check("discovery with location", api(a, "GET", "/fighters", {"q": b["name"], "lat": "-6.2", "lng": "106.8"}), 200, lambda d: d["total"] == 0)
    check("save location", api(b, "PATCH", "/fighters/me", {"city": "Jakarta", "lat": -6.21, "lng": 106.81}))
    check("distance band only", api(a, "GET", "/fighters", {"q": b["name"], "lat": "-6.2", "lng": "106.8", "radiusKm": "50"}), 200,
          lambda d: d["fighters"][0]["distanceBand"] == "1\u20135 km")
    check("public event detail", api(None, "GET", f"/events/{event}"), 200, lambda d: d["event"]["registeredCount"] == 1)
    check("own registration shown", api(b, "GET", f"/events/{event}"), 200, lambda d: d["event"]["yourRegistration"])
    check("unregister", api(b, "POST", f"/events/{event}/unregister"))
    for action, who in (("decline", b), ("cancel", c)):
        other = check(f"invite to {action}", api(c, "POST", "/sparring/requests", {"addresseeId": b["id"], "safetyAck": True}))["request"]["id"]
        check(action, api(who, "POST", f"/sparring/requests/{other}/{action}"))
    check("outbox", api(c, "GET", "/sparring/requests", {"box": "out"}), 200, lambda d: len(d["requests"]) == 2)
    check("conversations", api(b, "GET", "/messages/conversations"), 200, lambda d: d["conversations"] == [])
    check("block list", api(b, "GET", "/moderation/blocks"), 200, lambda d: d["blocked"] == [])
    check("read all", api(b, "POST", "/notifications/read-all"))
    check("community list", api(None, "GET", "/communities", {"q": "Smoke"}), 200, lambda d: len(d["communities"]) == 1)
    check("author deletes post", api(a, "DELETE", f"/communities/posts/{post}"))
    check("second member joins", api(c, "POST", f"/communities/{slug}/join"))
    check("leave community", api(c, "POST", f"/communities/{slug}/leave"))
    check("report to dismiss", api(b, "POST", "/moderation/reports", {"targetKind": "user", "targetId": c["id"], "reason": "other"}))
    report = next(r for r in api(a, "GET", "/admin/reports")[1]["reports"] if r["target_id"] == c["id"] and r["status"] == "open")
    check("dismiss", api(a, "POST", f"/admin/reports/{report['id']}/resolve", {"action": "dismiss"}))

    check("wrong password cannot delete", api(a, "DELETE", "/auth/account", {"password": "nope-nope-nope"}), 401)
    check("delete account", api(a, "DELETE", "/auth/account", {"password": PASSWORD}))
    check("community handed to member", api(b, "GET", f"/communities/{slug}"), 200, lambda d: d["community"]["yourRole"] == "owner")
    check("deleted account cannot log in",
          signin("alpha"), 400)
finally:
    db.execute("delete from public.communities where name = 'Smoke Crew'")
    db.execute("delete from public.reports where details = '' and reporter_id in (select id from public.profiles where nickname like %s)", (f"%_{RUN}",))
    db.execute("delete from auth.users where email like %s", (f"ff-%-{RUN}@example.com",))

print(f"{len(passed)} passed, {len(failed)} failed")
raise SystemExit(1 if failed else 0)
