#!/usr/bin/env python3
"""Creates (`add`) or removes (`remove`) the throwaway account used by the emulator login test."""
import json
import os
import secrets
import sys

import psycopg

EMAIL = "ff-emulator@example.com"
with psycopg.connect(os.environ["DATABASE_URL"]) as db:
    db.execute("delete from auth.users where email = %s", (EMAIL,))
    if sys.argv[1] == "add":
        password = "Ff" + secrets.token_hex(8)
        db.execute(
            "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,"
            " raw_app_meta_data, raw_user_meta_data, created_at, updated_at,"
            " confirmation_token, recovery_token, email_change, email_change_token_new)"
            " values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', %s,"
            " extensions.crypt(%s, extensions.gen_salt('bf')), now(), '{\"provider\":\"email\",\"providers\":[\"email\"]}',"
            " %s, now(), now(), '', '', '', '')",
            (EMAIL, password, json.dumps({"nickname": "emulator_test", "birthDate": "1990-01-01"})))
        print(EMAIL, password)
