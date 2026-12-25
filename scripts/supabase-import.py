#!/usr/bin/env python3
"""Copies the legacy SQLite data into Supabase, keeping numeric ids.

Passwords and tokens are NOT copied; migrated profiles have no login (auth_id is null).
SQLite is opened read-only. Refuses to run twice. Usage:
  DATABASE_URL=... supabase-import.py dev.db
"""
import os
import sqlite3
import sys

import psycopg

# source table -> (target table, {source column: target column}); order respects foreign keys
TABLES = [
    ("users", "profiles", {"email": "legacy_email", "password_hash": None, "updated_at": None, "email_verified_at": None}),
    ("fighter_profiles", "fighter_profiles", {"updated_at": None}),
    ("communities", "communities", {}),
    ("community_members", "community_members", {}),
    ("forum_threads", "forum_threads", {}),
    ("forum_posts", "forum_posts", {}),
    ("events", "events", {"lat": None, "lng": None}),
    ("event_registrations", "event_registrations", {}),
    ("sparring_requests", "sparring_requests", {}),
    ("sparring_matches", "sparring_matches", {}),
    ("blocks", "blocks", {}),
    ("reports", "reports", {}),
    ("messages", "messages", {}),
    ("notifications", "notifications", {}),
]

src = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
src.row_factory = sqlite3.Row
with psycopg.connect(os.environ["DATABASE_URL"]) as db:  # one transaction
    if db.execute("select count(*) from public.profiles where legacy_email is not null").fetchone()[0]:
        sys.exit("already imported")
    for source, target, rename in TABLES:
        rows = src.execute(f"select * from {source}").fetchall()
        for row in rows:
            data = {rename.get(k, k): row[k] for k in row.keys() if rename.get(k, k)}
            cols = ", ".join(data)
            marks = ", ".join(["%s"] * len(data))
            # psycopg sends str parameters untyped, so Postgres casts dates/json/booleans itself.
            values = [None if v is None else str(int(v)) if isinstance(v, float) and v.is_integer() else str(v) for v in data.values()]
            db.execute(f"insert into public.{target} ({cols}) overriding system value values ({marks})", values)
        got = db.execute(f"select count(*) from public.{target}" + (" where legacy_email is not null" if target == "profiles" else "")).fetchone()[0]
        if target not in ("profiles", "fighter_profiles"):
            assert got == len(rows), (target, got, len(rows))
        print(f"{target}: {len(rows)} imported")
        if db.execute("select 1 from information_schema.columns where table_schema='public' and table_name=%s and column_name='id'", (target,)).fetchone():
            db.execute(f"select setval(pg_get_serial_sequence('public.{target}','id'), greatest((select coalesce(max(id),0) from public.{target}), 1000))")
