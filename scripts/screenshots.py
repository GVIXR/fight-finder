#!/usr/bin/env python3
"""Takes the README screenshots from the real app, running on a throwaway local database.

All people, gyms and messages are made up. Nothing touches the live Supabase project.

    pip install "psycopg[binary]" pytest playwright pillow && npm ci && npm run build -w web
    TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/postgres python3 scripts/screenshots.py
"""
import base64
import io
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'supabase' / 'tests'))
import test_api as backend  # noqa: E402  (reuses its database setup and API caller)

OUT = ROOT / 'docs' / 'screenshots'
PORT = 4188
BASE = f'http://localhost:{PORT}'
WIDTH, HEIGHT = 390, 844
JAKARTA = timezone(timedelta(hours=7))


def reset_database():
    with psycopg.connect(backend.ADMIN_URL, autocommit=True) as admin:
        admin.execute(f'drop database if exists {backend.DB} with (force)')
        admin.execute(f'create database {backend.DB}')
    db = backend.connect()
    for file in [backend.HERE / 'supabase_stub.sql', *sorted(backend.HERE.parent.glob('migrations/*.sql'))]:
        db.execute(file.read_text())
    return db


def at(days, hour):
    """A time in Jakarta, relative to today."""
    day = datetime.now(JAKARTA) + timedelta(days=days)
    return day.replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def next_day(weekday, after=2):
    """Days from today to the next given weekday (Monday is 0), at least `after` days ahead."""
    today = datetime.now(JAKARTA).weekday()
    return after + (weekday - today - after) % 7


class Person:
    def __init__(self, db, name, lat, bio='', **profile):
        self.name = name
        self.auth = str(db.execute(
            "insert into auth.users(email, encrypted_password, email_confirmed_at, raw_user_meta_data) values"
            " (%s, 'x', now(), %s) returning id",
            (f'{name.lower()}@example.com', backend.Jsonb({'nickname': name, 'birthDate': '1996-05-01'}))).fetchone()[0])
        self.id = self('GET', '/auth/me')['user']['id']
        self('PATCH', '/fighters/me', {'bio': bio, 'city': 'Jakarta', 'country': 'Indonesia', 'lat': lat, 'lng': 106.82})
        self('PUT', '/fighters/me/profile', {
            'lookingForSparring': True, 'disciplines': [profile['primaryDiscipline']],
            'availability': [{'day': 2, 'from': '19:00', 'to': '21:00'}, {'day': 4, 'from': '19:00', 'to': '21:00'}, {'day': 6, 'from': '09:00', 'to': '11:00'}],
            **profile})

    def __call__(self, method, path, body=None):
        return backend.api(self, method, path, body)


def seed(db):
    me = Person(db, 'Raka', -6.21, 'Boxing three nights a week. Light, technical rounds.', primaryDiscipline='Boxing',
                disciplines=['Boxing', 'Muay Thai'], skillLevel='intermediate', experienceYears=3, weightKg=70, heightCm=174)
    dimas = Person(db, 'Dimas', -6.24, 'Counter-puncher. Happy to work on defence.', primaryDiscipline='Boxing',
                   skillLevel='intermediate', experienceYears=4, weightKg=71, heightCm=176)
    sari = Person(db, 'Sari', -6.19, 'Teep enthusiast. Technical sparring only.', primaryDiscipline='Muay Thai',
                  disciplines=['Muay Thai', 'Boxing'], skillLevel='intermediate', experienceYears=2, weightKg=66, heightCm=168)
    bayu = Person(db, 'Bayu', -6.3, 'Preparing for my first amateur bout.', primaryDiscipline='Boxing',
                  skillLevel='beginner', experienceYears=1, weightKg=73, heightCm=178)
    putri = Person(db, 'Putri', -6.17, 'No-gi, five-minute rounds.', primaryDiscipline='Brazilian Jiu-Jitsu',
                   skillLevel='advanced', experienceYears=6, weightKg=62, heightCm=165)

    def match(a, b, message=''):
        rid = a('POST', '/sparring/requests', {'addresseeId': b.id, 'safetyAck': True, 'message': message, 'ruleset': 'light-contact'})['request']['id']
        b('POST', f'/sparring/requests/{rid}/accept')
        return next(m['id'] for m in a('GET', '/sparring/matches')['matches'] if m['partner']['id'] == b.id)

    # Feedback from three earlier partners gives Dimas a summary on his profile.
    for partner in (sari, bayu, putri):
        m = match(partner, dimas)
        sid = partner('POST', f'/sparring/matches/{m}/sessions', {'startsAt': at(1, 19), 'venueName': 'Garuda Boxing Gym'})['session']['id']
        dimas('POST', f'/sparring/sessions/{sid}/confirm')
        db.execute("update public.sparring_sessions set starts_at = now() - interval '3 days' where id = %s", (sid,))
        partner('POST', f'/sparring/sessions/{sid}/feedback', {'attended': True, 'feltSafe': True})

    m = match(me, dimas, 'Three light rounds?')
    session = me('POST', f'/sparring/matches/{m}/sessions', {
        'startsAt': at(next_day(3), 19), 'venueName': 'Garuda Boxing Gym', 'note': '3 x 3 min, 16 oz gloves, headgear'})['session']['id']
    dimas('POST', f'/sparring/sessions/{session}/confirm')
    chat = [(me, 'Hey! Up for three light rounds this week?'), (dimas, 'Sure. Thursday evening works for me.'),
            (me, 'Great, I sent a proposal for 7 pm.'), (dimas, 'Confirmed 👊 Coach will be there too.'),
            (me, 'Perfect. 16 oz and headgear, see you there!')]
    for sender, text in chat:
        sender('POST', '/messages', {'recipientId': (dimas if sender is me else me).id, 'body': text})
    m = match(sari, me)
    sari('POST', f'/sparring/matches/{m}/sessions', {'startsAt': at(next_day(5), 9), 'venueName': 'Merdeka Muay Thai Camp', 'note': 'Technical, no elbows'})
    bayu('POST', '/sparring/requests', {'addresseeId': me.id, 'safetyAck': True, 'message': 'Could I get a few beginner rounds with you?',
                                        'ruleset': 'light-contact', 'gearRequired': ['16 oz gloves', 'headgear']})

    crew = me('POST', '/communities', {'name': 'Kemang Boxing Crew', 'description': 'Evening sessions and weekend road work.', 'city': 'Jakarta'})['community']['slug']
    grapplers = putri('POST', '/communities', {'name': 'Senayan Grapplers', 'description': 'No-gi rolls for every level.', 'city': 'Jakarta'})['community']['slug']
    for person in (dimas, sari, bayu):
        person('POST', f'/communities/{crew}/join')
    sari('POST', f'/communities/{grapplers}/join')
    for author, title, body in ((dimas, 'Thursday pads and rounds', 'Coach opens the gym at 18:30. Who is in?'),
                                (sari, 'Which headgear do you use?', 'Looking for something with good side vision.')):
        thread = author('POST', f'/communities/{crew}/threads', {'title': title, 'body': body})['thread']['id']
        for person, text in ((bayu, 'Count me in!'), (me, 'Same here.')):
            person('POST', f'/communities/threads/{thread}/posts', {'body': text})
    for host, title, discipline, form, days, seats, city in (
            (dimas, 'Saturday Open Mat', 'Boxing', 'open-mat', next_day(5, 4), 20, 'Jakarta'), (dimas, 'Clinch Seminar', 'Muay Thai', 'seminar', next_day(6, 9), 12, 'Jakarta'),
            (putri, 'Friendly No-Gi Rolls', 'Brazilian Jiu-Jitsu', 'open-mat', next_day(5, 14), 16, 'Bandung')):
        event = host('POST', '/events', {'title': title, 'discipline': discipline, 'format': form, 'city': city, 'startsAt': at(days, 9), 'capacity': seats,
                                         'venueName': 'Community Hall', 'safetyRequirements': ['headgear', 'coach present'],
                                         'description': 'Light contact, all levels welcome.'})['event']['id']
        for guest in (me, bayu):
            if (guest, title) != (me, 'Clinch Seminar'):
                guest('POST', f'/events/{event}/register')
    return me, dimas, crew


def signed_in_page(browser, person, dark=False):
    def b64(data):
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')
    expires = int(time.time()) + 3600
    token = f"{b64({'alg': 'HS256'})}.{b64({'sub': person.auth, 'exp': expires})}.c2ln"
    user = {'id': person.auth, 'aud': 'authenticated', 'email': f'{person.name.lower()}@example.com', 'app_metadata': {}, 'user_metadata': {'termsVersion': re.search(r"TERMS_VERSION = '(.+?)'", (ROOT / 'web/src/terms.ts').read_text())[1]}, 'created_at': '2026-01-01'}
    session = {'access_token': token, 'refresh_token': 'r', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': expires, 'user': user}
    context = browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=2, timezone_id='Asia/Jakarta', locale='en-GB',
                                  service_workers='block', color_scheme='dark' if dark else 'light')
    context.add_init_script(f"localStorage.setItem('sb-wtyrfguedysnuawqgnit-auth-token', {json.dumps(json.dumps(session))})")
    headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}

    def answer(route):
        request = route.request
        status, body = 200, user
        if request.method == 'OPTIONS':
            return route.fulfill(status=200, headers=headers)
        if 'rpc/api' in request.url:
            call = json.loads(request.post_data)
            try:
                body = backend.api(person, call['method'], call['path'], call.get('body'))
            except backend.Refused as err:
                status, body = err.status, {'code': err.code, 'message': str(err)}
        route.fulfill(status=status, headers=headers, content_type='application/json', body=json.dumps(body))
    context.route('**/*.supabase.co/**', answer)
    return context.new_page()


def save(png, name):
    """Rounds the corners like a phone screen and shrinks the file."""
    image = Image.open(io.BytesIO(png)).convert('RGB').resize((WIDTH * 3 // 2, HEIGHT * 3 // 2), Image.LANCZOS)
    mask = Image.new('L', image.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, image.width - 1, image.height - 1), 44, fill=255)
    image.putalpha(mask)
    image.quantize(200, method=Image.Quantize.FASTOCTREE).save(OUT / f'{name}.png', optimize=True)


def loading_gif(browser):
    page = browser.new_context(viewport={'width': 360, 'height': 420}).new_page()
    page.add_init_script('const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => (ms === 1600 ? 0 : t(f, ms, ...a));')
    page.goto(BASE)
    page.wait_for_selector('.punch.full')
    page.evaluate('document.fonts.ready')
    frames = []
    for i in range(32):
        page.evaluate('t => document.getAnimations().forEach(a => { a.pause(); a.currentTime = a.effect.getComputedTiming().iterations === Infinity ? t : 1e5; })', i * 50)
        frames.append(Image.open(io.BytesIO(page.screenshot())).convert('RGB').quantize(48, dither=Image.Dither.NONE))
    frames[0].save(OUT / 'loading.gif', save_all=True, append_images=frames[1:], duration=50, loop=0, optimize=True)


def main():
    me, dimas, crew = seed(reset_database())
    for old in OUT.glob('*.*'):
        old.unlink()
    server = subprocess.Popen(['npx', 'vite', 'preview', '--port', str(PORT), '--strictPort'], cwd=ROOT / 'web', stdout=subprocess.DEVNULL)
    try:
        time.sleep(4)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            loading_gif(browser)
            page = browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=2).new_page()
            page.goto(f'{BASE}/login')
            page.wait_for_selector('.hero-art')
            page.evaluate('() => document.getAnimations().forEach(a => { a.pause(); a.currentTime = 1200; })')
            save(page.screenshot(), 'login')
            light, dark = signed_in_page(browser, me), signed_in_page(browser, me, dark=True)
            for page, name, path, ready in (
                    (light, 'discover', '/', '.fighter-card, .card-title'), (light, 'match', '/match', '.card-title'),
                    (light, 'sessions', '/match?tab=matches', 'text=Garuda'), (light, 'chat', f'/chat/{dimas.id}', '.bubble'),
                    (light, 'fighter', f'/fighter/{dimas.id}', 'text=showed up'), (light, 'events', '/events', 'text=Saturday Open Mat'),
                    (light, 'crew', f'/community/{crew}', 'text=Thursday pads'), (light, 'notifications', '/notifications', '.notice'),
                    (light, 'timer', '/timer', '.app-shell .page'), (dark, 'discover-dark', '/', '.card-title')):
                page.goto(BASE + path)
                page.wait_for_selector('.punch', state='detached', timeout=15000)
                page.wait_for_selector(ready, timeout=15000)
                page.wait_for_timeout(1200)
                save(page.screenshot(), name)
                print('saved', name)
    finally:
        server.terminate()


if __name__ == '__main__':
    main()
