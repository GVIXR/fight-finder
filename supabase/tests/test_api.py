"""Tests the real backend (supabase/migrations) on a throwaway PostgreSQL database.

    pip install "psycopg[binary]" pytest
    TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/postgres pytest supabase/tests
"""
import json
import os
import pathlib
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest
from psycopg.types.json import Jsonb

ADMIN_URL = os.environ["TEST_DATABASE_URL"]
DB = "fight_finder_test"
HERE = pathlib.Path(__file__).parent
PASSWORD = "Test-pass-12345"


class Refused(Exception):
    def __init__(self, status, code):
        super().__init__(f"{status} {code}")
        self.status, self.code = status, code


def connect():
    return psycopg.connect(ADMIN_URL, dbname=DB, autocommit=True)


@pytest.fixture(scope="session", autouse=True)
def database():
    with psycopg.connect(ADMIN_URL, autocommit=True) as admin:
        admin.execute(f"drop database if exists {DB} with (force)")
        admin.execute(f"create database {DB}")
    with connect() as conn:
        for file in [HERE / "supabase_stub.sql", *sorted(HERE.parent.glob("migrations/*.sql"))]:
            with conn.transaction():
                conn.execute(file.read_text())


@pytest.fixture
def db():
    with connect() as conn:
        yield conn


def api(user, method, path, body=None):
    """Calls public.api() the way PostgREST does: as a restricted role with the caller's id."""
    with connect() as conn, conn.transaction():
        conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (user.auth if user else "",))
        conn.execute(f"set local role {'authenticated' if user else 'anon'}")
        try:
            return conn.execute("select public.api(%s, %s, %s)", (method, path, Jsonb(body or {}))).fetchone()[0]
        except psycopg.Error as err:
            if err.sqlstate != "PGRST":
                raise
            raise Refused(json.loads(err.diag.message_detail)["status"], json.loads(err.diag.message_primary)["code"]) from None


def refused(status, user, method, path, body=None):
    with pytest.raises(Refused) as err:
        api(user, method, path, body)
    assert err.value.status == status, err.value
    return err.value.code


class User:
    count = 0

    def __init__(self, db, **profile):
        User.count += 1
        self.name = f"user_{User.count}"
        self.auth = str(db.execute(
            "insert into auth.users(email, encrypted_password, email_confirmed_at, raw_user_meta_data) values"
            " (%s, extensions.crypt(%s, extensions.gen_salt('bf', 4)), now(), %s) returning id",
            (f"{self.name}@example.com", PASSWORD, Jsonb({"nickname": self.name, "birthDate": "1990-01-01"}))).fetchone()[0])
        self.id = api(self, "GET", "/auth/me")["user"]["id"]
        api(self, "PUT", "/fighters/me/profile", {
            "primaryDiscipline": "Boxing", "disciplines": ["Boxing"], "skillLevel": "beginner", "weightKg": 70, **profile})

    def notes(self):
        return [n["type"] for n in api(self, "GET", "/notifications")["notifications"]]


def match(a, b):
    rid = api(a, "POST", "/sparring/requests", {"addresseeId": b.id, "safetyAck": True})["request"]["id"]
    api(b, "POST", f"/sparring/requests/{rid}/accept")
    return next(m["id"] for m in api(a, "GET", "/sparring/matches")["matches"] if m["partner"]["id"] == b.id)


def when(db, interval):
    return db.execute("select (now() + %s::interval)::text", (interval,)).fetchone()[0]


def played(db, a, b):
    """A confirmed session that already took place."""
    m = match(a, b)
    sid = api(a, "POST", f"/sparring/matches/{m}/sessions", {"startsAt": when(db, "1 day"), "venueName": "Main Gym"})["session"]["id"]
    api(b, "POST", f"/sparring/sessions/{sid}/confirm")
    db.execute("update public.sparring_sessions set starts_at = now() - interval '2 hours' where id = %s", (sid,))
    return sid


def event(db, owner, **extra):
    return api(owner, "POST", "/events", {"title": "Open mat", "discipline": "Boxing", "format": "open-mat", "city": "Jakarta",
                                          "startsAt": when(db, "5 days"), "capacity": 1, **extra})["event"]["id"]


def test_clients_cannot_bypass_the_api(db):
    a = User(db)
    tables = [r[0] for r in db.execute("select tablename from pg_tables where schemaname = 'public'")]
    assert len(tables) >= 16
    for table in tables:
        with connect() as conn, conn.transaction():
            conn.execute("set local role authenticated")
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute(f"select * from public.{table}")
    with connect() as conn, conn.transaction():
        conn.execute("set local role authenticated")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("select app.core_api('GET', '/auth/me', '{}')")
    assert refused(401, None, "GET", "/sparring/sessions") == "unauthorized"
    refused(403, a, "GET", "/admin/reports")
    refused(404, a, "GET", "/nope")


def test_minors_cannot_sign_up(db):
    with pytest.raises(psycopg.errors.RaiseException):
        db.execute("insert into auth.users(email, raw_user_meta_data) values ('kid@example.com', %s)",
                   (Jsonb({"nickname": "kid", "birthDate": "2015-01-01"}),))


def test_request_match_chat_and_end(db):
    a, b, c = User(db), User(db), User(db)
    refused(403, a, "POST", "/messages", {"recipientId": b.id, "body": "hi"})
    assert refused(400, a, "POST", "/sparring/requests", {"addresseeId": b.id}) == "safety_ack"
    rid = api(a, "POST", "/sparring/requests", {"addresseeId": b.id, "safetyAck": True})["request"]["id"]
    refused(409, b, "POST", "/sparring/requests", {"addresseeId": a.id, "safetyAck": True})
    refused(403, a, "POST", f"/sparring/requests/{rid}/accept")
    refused(403, c, "POST", f"/sparring/requests/{rid}/accept")
    api(b, "POST", f"/sparring/requests/{rid}/accept")
    assert refused(409, a, "POST", "/sparring/requests", {"addresseeId": b.id, "safetyAck": True}) == "already_matched"
    api(a, "POST", "/messages", {"recipientId": b.id, "body": "hi"})
    assert len(api(b, "GET", f"/messages/conversations/{a.id}")["messages"]) == 1
    refused(403, c, "GET", f"/messages/conversations/{a.id}")
    m = api(a, "GET", "/sparring/matches")["matches"][0]["id"]
    refused(403, c, "POST", f"/sparring/matches/{m}/end")
    api(a, "POST", f"/sparring/matches/{m}/end")
    refused(403, a, "POST", "/messages", {"recipientId": b.id, "body": "still?"})


def test_closed_to_sparring_and_unverified(db):
    a, b = User(db), User(db, lookingForSparring=False)
    assert refused(403, a, "POST", "/sparring/requests", {"addresseeId": b.id, "safetyAck": True}) == "not_looking"
    db.execute("update auth.users set email_confirmed_at = null where id = %s", (a.auth,))
    assert refused(403, a, "POST", "/sparring/requests", {"addresseeId": b.id, "safetyAck": True}) == "verify_email"


def test_block_closes_chat_and_session_for_good(db):
    a, b = User(db), User(db)
    m = match(a, b)
    api(a, "POST", f"/sparring/matches/{m}/sessions", {"startsAt": when(db, "1 day"), "venueName": "Main Gym"})
    api(a, "POST", f"/moderation/blocks/{b.id}")
    refused(404, b, "GET", f"/fighters/{a.id}")
    assert api(b, "GET", "/sparring/sessions")["sessions"] == []
    api(a, "POST", f"/moderation/blocks/{b.id}/unblock")
    assert refused(403, b, "POST", "/messages", {"recipientId": a.id, "body": "hey"}) == "not_matched"


def test_session_needs_both_sides(db):
    a, b, c = User(db), User(db), User(db)
    m = match(a, b)
    path = f"/sparring/matches/{m}/sessions"
    good = {"startsAt": when(db, "2 days"), "venueName": "Main Gym"}
    refused(404, c, "POST", path, good)
    refused(400, a, "POST", path, {**good, "startsAt": when(db, "-1 hour")})
    refused(400, a, "POST", path, {"venueName": "Main Gym"})
    refused(400, a, "POST", path, {**good, "venueName": " "})
    first = api(a, "POST", path, good)["session"]
    assert first["proposedByMe"] and "session_proposed" in b.notes()
    refused(403, a, "POST", f"/sparring/sessions/{first['id']}/confirm")
    refused(404, c, "POST", f"/sparring/sessions/{first['id']}/confirm")
    second = api(b, "POST", path, {**good, "venueName": "Other Gym"})["session"]  # counter-proposal
    refused(409, b, "POST", f"/sparring/sessions/{first['id']}/confirm")
    assert api(a, "POST", f"/sparring/sessions/{second['id']}/confirm")["session"]["status"] == "confirmed"
    assert [s["venueName"] for s in api(a, "GET", "/sparring/sessions")["sessions"]] == ["Other Gym"]
    refused(409, b, "POST", f"/sparring/sessions/{second['id']}/feedback", {"attended": True, "feltSafe": True})
    api(b, "POST", f"/sparring/sessions/{second['id']}/cancel")
    assert "session_cancelled" in a.notes() and api(a, "GET", "/sparring/sessions")["sessions"] == []


def test_ending_a_match_cancels_the_session(db):
    a, b = User(db), User(db)
    m = match(a, b)
    api(a, "POST", f"/sparring/matches/{m}/sessions", {"startsAt": when(db, "2 days"), "venueName": "Main Gym"})
    api(b, "POST", f"/sparring/matches/{m}/end")
    assert api(a, "GET", "/sparring/sessions")["sessions"] == []
    refused(409, a, "POST", f"/sparring/matches/{m}/sessions", {"startsAt": when(db, "2 days"), "venueName": "Main Gym"})


def test_feedback_is_only_public_from_three_partners(db):
    star, partners = User(db), [User(db) for _ in range(3)]
    for i, p in enumerate(partners):
        sid = played(db, p, star)
        assert api(p, "GET", "/sparring/sessions")["sessions"][0]["needsFeedback"]
        refused(400, p, "POST", f"/sparring/sessions/{sid}/feedback", {"attended": True})
        api(p, "POST", f"/sparring/sessions/{sid}/feedback", {"attended": False} if i == 0 else {"attended": True, "feltSafe": i == 1})
        assert refused(409, p, "POST", f"/sparring/sessions/{sid}/feedback", {"attended": False}) == "duplicate"
        trust = api(p, "GET", f"/fighters/{star.id}")["fighter"]["trust"]
        assert (trust is None) == (i < 2)
    assert trust == {"partners": 3, "showedUpPct": 67, "feltSafePct": 50}


def test_waitlist_moves_up(db):
    owner, b, c, d = (User(db) for _ in range(4))
    e = event(db, owner)
    with ThreadPoolExecutor(2) as pool:
        got = list(pool.map(lambda u: api(u, "POST", f"/events/{e}/register")["registration"]["status"], (b, c)))
    assert sorted(got) == ["registered", "waitlist"]
    first, second = (b, c) if got[0] == "registered" else (c, b)
    api(d, "POST", f"/events/{e}/register")
    api(first, "POST", f"/events/{e}/unregister")
    status = lambda u: (api(u, "GET", f"/events/{e}")["event"]["yourRegistration"] or {}).get("status")
    assert (status(second), status(d)) == ("registered", "waitlist") and "waitlist_promoted" in second.notes()
    api(second, "DELETE", "/auth/account", {"password": PASSWORD})
    assert status(d) == "registered"


def test_edit_and_cancel_event(db):
    owner, b, c = User(db), User(db), User(db)
    e = event(db, owner)
    api(b, "POST", f"/events/{e}/register")
    api(c, "POST", f"/events/{e}/register")
    refused(403, b, "PATCH", f"/events/{e}", {"title": "Mine now"})
    changed = api(owner, "PATCH", f"/events/{e}", {"title": "Bigger mat", "capacity": 2})["event"]
    assert (changed["title"], changed["registeredCount"], changed["city"]) == ("Bigger mat", 2, "Jakarta")
    refused(409, owner, "PATCH", f"/events/{e}", {"capacity": 1})
    refused(403, b, "POST", f"/events/{e}/cancel")
    api(owner, "POST", f"/events/{e}/cancel")
    assert "event_cancelled" in b.notes()
    refused(409, User(db), "POST", f"/events/{e}/register")
    refused(409, owner, "PATCH", f"/events/{e}", {"title": "Again"})


def test_location_and_radius(db):
    a, b, far = User(db), User(db), User(db)
    assert refused(400, a, "GET", "/fighters", {"radiusKm": "25"}) == "no_location"
    for u, lat in ((a, -6.2), (b, -6.21), (far, -7.8)):
        api(u, "PATCH", "/fighters/me", {"lat": lat, "lng": 106.8})
    found = api(a, "GET", "/fighters", {"radiusKm": "25"})["fighters"]
    assert [f["id"] for f in found] == [b.id] and found[0]["distanceBand"] == "1–5 km"
    assert not {"lat", "lng", "email", "birth_date"} & set(found[0])
    assert "far-away" in next(x for x in api(a, "GET", "/matching/candidates", {"limit": "50"})["candidates"]
                              if x["fighter"]["id"] == far.id)["score"]["flags"]
    api(a, "DELETE", "/fighters/me/location")
    assert api(a, "GET", "/auth/me")["location"] == {"lat": None, "lng": None}


def test_photo_paths_and_storage_policies(db):
    a, b = User(db), User(db)
    path = f"{a.auth}/photo-1.jpg"
    refused(400, b, "PUT", "/fighters/me/avatar", {"path": path})
    refused(400, a, "PUT", "/fighters/me/avatar", {"path": f"{a.auth}/../x.jpg"})
    assert api(a, "PUT", "/fighters/me/avatar", {"path": path})["fighter"]["avatar"] == path
    assert api(a, "PUT", "/fighters/me/avatar", {"path": None})["fighter"]["avatar"] is None

    def as_user(user, sql):
        with connect() as conn, conn.transaction():
            conn.execute("select set_config('request.jwt.claim.sub', %s, true)", (user.auth,))
            conn.execute("set local role authenticated")
            return conn.execute(sql, (path,)).rowcount
    insert = "insert into storage.objects(bucket_id, name) values ('avatars', %s)"
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_user(b, insert)
    as_user(a, insert)
    delete = "delete from storage.objects where name = %s"
    assert as_user(b, delete) == 0
    db.execute("update public.profiles set is_admin = true where id = %s", (b.id,))
    assert as_user(b, delete) == 1


def test_reports_keep_content_and_can_remove_it(db):
    admin, a, b = User(db), User(db), User(db)
    db.execute("update public.profiles set is_admin = true where id = %s", (admin.id,))
    match(a, b)
    msg = api(a, "POST", "/messages", {"recipientId": b.id, "body": "rude words"})["message"]["id"]
    report = {"targetKind": "message", "targetId": msg, "reason": "harassment"}
    refused(404, a, "POST", "/moderation/reports", report)       # own message
    refused(404, User(db), "POST", "/moderation/reports", report)  # someone else's chat
    api(b, "POST", "/moderation/reports", report)
    api(b, "POST", "/moderation/reports", report)
    first, second = api(admin, "GET", "/admin/reports")["reports"][:2]
    assert (first["content"], first["target_nickname"]) == ("rude words", a.name)
    refused(403, a, "POST", f"/admin/reports/{first['id']}/resolve", {"action": "dismiss"})
    refused(400, admin, "POST", f"/admin/reports/{first['id']}/resolve", {"action": "explode"})
    api(admin, "POST", f"/admin/reports/{first['id']}/resolve", {"action": "remove"})
    assert api(b, "GET", f"/messages/conversations/{a.id}")["messages"] == []
    api(admin, "POST", f"/admin/reports/{second['id']}/resolve", {"action": "suspend", "days": 1})
    assert refused(403, a, "GET", "/auth/me") == refused(403, a, "GET", "/sparring/sessions") == "suspended"
    e = event(db, b)
    api(admin, "POST", f"/events/{e}/register")
    api(admin, "POST", "/moderation/reports", {"targetKind": "event", "targetId": e, "reason": "unsafe-behavior"})
    rid = api(admin, "GET", "/admin/reports")["reports"][0]["id"]
    api(admin, "POST", f"/admin/reports/{rid}/resolve", {"action": "remove"})
    refused(404, b, "GET", f"/events/{e}")
    assert "event_cancelled" in admin.notes()


def test_community_threads_and_owner_leaving(db):
    a, b, c = User(db), User(db), User(db)
    slug = api(a, "POST", "/communities", {"name": "Test Crew"})["community"]["slug"]
    refused(403, b, "POST", f"/communities/{slug}/threads", {"title": "Hello"})
    assert refused(409, a, "POST", f"/communities/{slug}/leave") == "last_owner"
    for u in (b, c):
        api(u, "POST", f"/communities/{slug}/join")
    thread = api(b, "POST", f"/communities/{slug}/threads", {"title": "Hello"})["thread"]["id"]
    refused(403, c, "DELETE", f"/communities/threads/{thread}")
    api(a, "POST", f"/communities/{slug}/leave")
    assert api(b, "GET", f"/communities/{slug}")["community"]["yourRole"] == "owner"
    api(b, "DELETE", f"/communities/threads/{thread}")
    assert api(None, "GET", f"/communities/{slug}/threads")["threads"] == []
    api(c, "POST", f"/communities/{slug}/leave")


def test_rate_limit(db):
    a, b = User(db), User(db)
    match(a, b)
    for _ in range(30):
        api(a, "POST", "/messages", {"recipientId": b.id, "body": "spam"})
    assert refused(429, a, "POST", "/messages", {"recipientId": b.id, "body": "spam"}) == "rate_limited"
    api(b, "POST", "/messages", {"recipientId": a.id, "body": "stop"})


def test_delete_account(db):
    a, b = User(db), User(db)
    played(db, a, b)
    refused(401, a, "DELETE", "/auth/account", {"password": "wrong"})
    api(a, "DELETE", "/auth/account", {"password": PASSWORD})
    refused(404, b, "GET", f"/fighters/{a.id}")
    assert api(b, "GET", "/sparring/sessions")["sessions"] == []


def test_suggestions_skip_current_partners(db):
    a, b, c = User(db), User(db), User(db)

    def suggested():
        return {x["fighter"]["id"] for x in api(a, "GET", "/matching/candidates", {"limit": "50"})["candidates"]} & {b.id, c.id}
    assert suggested() == {b.id, c.id}
    m = match(a, b)
    api(c, "POST", "/sparring/requests", {"addresseeId": a.id, "safetyAck": True})
    assert suggested() == set()
    # Having a partner does not hide someone from everybody else.
    others = {x["fighter"]["id"] for x in api(User(db), "GET", "/matching/candidates", {"limit": "50"})["candidates"]}
    assert {a.id, b.id} <= others
    api(a, "POST", f"/sparring/matches/{m}/end")
    assert suggested() == {b.id}


def test_crew_links_photo_and_editing(db):
    a, b = User(db), User(db)
    links = {"instagram": "https://www.instagram.com/crew", "tiktok": "https://www.tiktok.com/@crew", "facebook": "https://web.facebook.com/crew",
             "whatsapp": "https://chat.whatsapp.com/AbC123", "website": "https://crew.example.com/join?x=1", "youtube": ""}
    crew = api(a, "POST", "/communities", {"name": "Link Crew", "links": links, "avatar": f"{a.auth}/one.jpg"})["community"]
    del links["youtube"]
    assert (crew["links"], crew["avatar"], crew["yourRole"]) == (links, f"{a.auth}/one.jpg", "owner")
    path = f"/communities/{crew['slug']}"
    for bad in ({"instagram": "https://evil.com/instagram.com"}, {"instagram": "https://instagram.com.evil.com/x"}, {"instagram": "https://eviltagram.com/"},
                {"website": "javascript:alert(1)"}, {"website": "http://crew.example.com"}, {"tiktok": 'https://tiktok.com/"><b>'},
                {"instagram": "https://evil.com@instagram.com/"}, {"onlyfans": "https://example.com"}, ["x"]):
        refused(400, a, "PATCH", path, {"links": bad})
        refused(400, a, "POST", "/communities", {"name": "Bad Crew", "links": bad})
    refused(400, a, "PATCH", path, {"avatar": f"{b.auth}/one.jpg"})
    api(b, "POST", f"{path}/join")
    refused(403, b, "PATCH", path, {"name": "Mine"})
    refused(401, None, "PATCH", path, {"name": "Mine"})
    changed = api(a, "PATCH", path, {"description": "New", "links": {"x": "https://x.com/crew"}, "avatar": None})["community"]
    assert (changed["name"], changed["description"], changed["links"], changed["avatar"]) == ("Link Crew", "New", {"x": "https://x.com/crew"}, None)
    assert api(None, "GET", path)["community"]["links"] == {"x": "https://x.com/crew"}


def test_crew_reports(db):
    admin, a, b = User(db), User(db), User(db)
    db.execute("update public.profiles set is_admin = true, bio = 'keep me' where id = %s", (admin.id,))
    crew = api(a, "POST", "/communities", {"name": "Rude Crew", "description": "rude", "links": {"x": "https://x.com/rude"}})["community"]
    api(b, "POST", "/moderation/reports", {"targetKind": "community", "targetId": crew["id"], "reason": "harassment"})
    report = api(admin, "GET", "/admin/reports")["reports"][0]
    assert report["content"] == "Rude Crew\nrude\nhttps://x.com/rude" and report["target_nickname"] == a.name
    refused(403, b, "POST", f"/admin/reports/{report['id']}/resolve", {"action": "remove"})
    api(admin, "POST", f"/admin/reports/{report['id']}/resolve", {"action": "remove"})
    after = api(None, "GET", f"/communities/{crew['slug']}")["community"]
    assert (after["description"], after["links"]) == ("", {})
    refused(409, admin, "POST", f"/admin/reports/{report['id']}/resolve", {"action": "remove"})
    assert db.execute("select count(*) from public.profiles where bio = 'keep me'").fetchone()[0] == 1
