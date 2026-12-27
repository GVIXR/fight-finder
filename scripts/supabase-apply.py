#!/usr/bin/env python3
"""Applies supabase/migrations/*.sql that are not yet recorded, each in one transaction.

Needs `pip install "psycopg[binary]"` and DATABASE_URL (use the session pooler URL).
Also run by .github/workflows/database.yml, whose log is public: print no row data and no address.
"""
import os
import pathlib

import psycopg

url = os.environ.get("DATABASE_URL", "").strip()
if not url:
    raise SystemExit("DATABASE_URL is empty: add it as a repository secret.")
if "[" in url:
    raise SystemExit("DATABASE_URL still contains the [YOUR-PASSWORD] placeholder.")
if "@db." in url:
    raise SystemExit("DATABASE_URL is the direct address, which GitHub cannot reach (IPv6 only). Use the Session pooler address.")

current = "connecting"
try:
    with psycopg.connect(url, autocommit=True, connect_timeout=20) as db:
        db.execute("create schema if not exists supabase_migrations")
        db.execute(
            "create table if not exists supabase_migrations.schema_migrations "
            "(version text primary key, statements text[], name text)"
        )
        done = {r[0] for r in db.execute("select version from supabase_migrations.schema_migrations")}
        for file in sorted(pathlib.Path(__file__).parent.parent.glob("supabase/migrations/*.sql")):
            version, name = file.stem.split("_", 1)
            if version in done:
                print("already applied", file.name)
                continue
            current = file.name
            sql = file.read_text()
            with db.transaction():
                db.execute(sql)
                db.execute(
                    "insert into supabase_migrations.schema_migrations values (%s, %s, %s)",
                    (version, [sql], name),
                )
            print("applied", file.name)
        db.execute("select public.api('GET', '/events')")
        print("Database is up to date.")
except psycopg.Error as err:
    if err.sqlstate:  # reported by the database; DETAIL is left out because it can hold row data
        reason = f"{err.sqlstate}: {err.diag.message_primary}"
    elif "password authentication failed" in str(err):
        reason = "wrong password or user name"
    else:
        reason = "cannot reach the database, check the address and password"
    raise SystemExit(f"FAILED ({current}): {reason}") from None
