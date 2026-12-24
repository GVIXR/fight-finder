#!/usr/bin/env python3
"""Runtime check of the debug APK on a running emulator (used by CI).

1. Backend off: the login screen must render, and login must show a readable error.
2. Backend on: logging in must reach the signed-in app and tab navigation must work.
Usage: android-smoke.py <apk> <output-dir>
"""
import json, os, re, subprocess, sys, tempfile, time, urllib.request
import xml.etree.ElementTree as ET

APK, OUT = sys.argv[1], sys.argv[2]
PKG = "com.gvixr.fightfinder"
EMAIL, PASSWORD = "smoke@example.com", "smokepass12345"
TABS = [("events", "Upcoming events"), ("match", "Best sparring partners"),
        ("crew", "communities"), ("profile", "Public profile")]
os.makedirs(OUT, exist_ok=True)


def adb(*args, check=True):
    return subprocess.run(["adb", *args], check=check, capture_output=True, timeout=120).stdout


def nodes():
    adb("shell", "rm", "-f", "/sdcard/w.xml", check=False)
    adb("shell", "uiautomator", "dump", "/sdcard/w.xml", check=False)
    raw = adb("exec-out", "cat", "/sdcard/w.xml", check=False)
    try:
        return list(ET.fromstring(raw).iter("node")), raw
    except ET.ParseError:
        return [], raw


def label(n):
    return (n.get("text", "") + " " + n.get("content-desc", "")).lower()


def shot(name):
    with open(f"{OUT}/{name}.png", "wb") as f:
        f.write(adb("exec-out", "screencap", "-p"))


def wait_for(text, name, timeout=90):
    end = time.time() + timeout
    raw = b""
    while time.time() < end:
        found, raw = nodes()
        if any(text.lower() in label(n) for n in found):
            shot(name)
            print(f"PASS {name}: saw {text!r}", flush=True)
            return
        time.sleep(2)
    shot(name + "-FAILED")
    with open(f"{OUT}/{name}-FAILED.xml", "wb") as f:
        f.write(raw)
    raise SystemExit(f"FAIL {name}: {text!r} never appeared")


def tap(match):
    for _ in range(15):
        hit = [n for n in nodes()[0] if match(n)]
        if hit:
            x1, y1, x2, y2 = map(int, re.findall(r"\d+", hit[-1].get("bounds")))
            print("tap", hit[-1].get("bounds"), repr(label(hit[-1])), flush=True)
            adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
            time.sleep(1.5)
            return
        time.sleep(2)
    shot("tap-FAILED")
    raise SystemExit("FAIL: element to tap not found")


def launch():
    adb("shell", "pm", "clear", PKG)
    adb("shell", "am", "start", "-W", "-n", f"{PKG}/.MainActivity")


def login():
    for field, value in (("email", EMAIL), ("password", PASSWORD)):
        tap(lambda n: n.get("resource-id", "").split("/")[-1] == field)
        adb("shell", "input", "text", value)
    adb("shell", "input", "keyevent", "66")


def start_server():
    env = {**os.environ, "PORT": "8080", "FIGHT_FINDER_DB": tempfile.mkdtemp() + "/smoke.db"}
    log = open(f"{OUT}/server.log", "w")
    proc = subprocess.Popen(["node", "server/dist/index.js"], env=env, stdout=log, stderr=log)
    for _ in range(30):
        try:
            urllib.request.urlopen("http://127.0.0.1:8080/healthz", timeout=2)
            break
        except OSError:
            time.sleep(1)
    body = {"email": EMAIL, "password": PASSWORD, "nickname": "smoketest", "birthDate": "1990-01-01"}
    urllib.request.urlopen(urllib.request.Request(
        "http://127.0.0.1:8080/api/v1/auth/register",
        json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=10)
    return proc


server = None
try:
    adb("install", "-r", APK)
    launch()
    wait_for("Enter the ring", "1-login-screen-no-server")
    login()
    wait_for("Cannot reach the Fight Finder server", "2-login-error-no-server")

    server = start_server()
    launch()
    wait_for("Enter the ring", "3-login-screen")
    login()
    wait_for("Discover", "4-signed-in")
    # Each marker exists only on that page, never in the tab bar.
    for i, (tab, marker) in enumerate(TABS, 5):
        tap(lambda n: label(n).strip().endswith(tab))
        wait_for(marker, f"{i}-{tab}-tab", timeout=20)
    print("ALL PASS")
finally:
    with open(f"{OUT}/logcat.txt", "wb") as f:
        f.write(adb("logcat", "-d", check=False))
    if server:
        server.terminate()
