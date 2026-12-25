#!/usr/bin/env python3
"""Applies supabase/migrations/*.sql that are not yet recorded, each in one transaction.

Needs `pip install "psycopg[binary]"` and DATABASE_URL (use the session pooler URL).
"""
import os
import pathlib

import psycopg

with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
    db.execute("create schema if not exists supabase_migrations")
    db.execute(
        "create table if not exists supabase_migrations.schema_migrations "
        "(version text primary key, statements text[], name text)"
    )
    done = {r[0] for r in db.execute("select version from supabase_migrations.schema_migrations")}
    for file in sorted(pathlib.Path(__file__).parent.parent.glob("supabase/migrations/*.sql")):
        version, name = file.stem.split("_", 1)
        if version in done:
            continue
        sql = file.read_text()
        with db.transaction():
            db.execute(sql)
            db.execute(
                "insert into supabase_migrations.schema_migrations values (%s, %s, %s)",
                (version, [sql], name),
            )
        print("applied", file.name)
