#!/usr/bin/env python3
"""Runtime check of the debug APK on a running emulator (used by CI).

1. The login screen renders and a wrong password shows Supabase's answer (backend reachable).
2. With SMOKE_EMAIL/SMOKE_PASSWORD set: login reaches the signed-in app and every tab loads.
Usage: android-smoke.py <apk> <output-dir>
"""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

APK, OUT = sys.argv[1], sys.argv[2]
PKG = "com.gvixr.fightfinder"
EMAIL, PASSWORD = os.environ.get("SMOKE_EMAIL", ""), os.environ.get("SMOKE_PASSWORD", "")
TABS = [("events", "Upcoming events"), ("match", "Best sparring partners"),
        ("crew", "jakarta striking club"), ("profile", "Public profile")]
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


def login(email, password):
    for field, value in (("email", email), ("password", password)):
        tap(lambda n: n.get("resource-id", "").split("/")[-1] == field)
        adb("shell", "input", "text", value)
    adb("shell", "input", "keyevent", "66")


try:
    adb("install", "-r", APK)
    # Launcher icon, captured before any login so it works without credentials.
    # The app info page shows it; the home screen does not.
    adb("shell", "am", "start", "-W", "-a", "android.settings.APPLICATION_DETAILS_SETTINGS", "-d", f"package:{PKG}")
    time.sleep(4)
    shot("0-launcher-icon")
    adb("shell", "input", "keyevent", "3")
    if os.environ.get("SMOKE_UPDATE"):
        # An old test build finds the latest release, downloads it and reaches Android's installer. The test
        # build has another key, so Android must refuse the file and the app must explain why.
        adb("shell", "appops", "set", PKG, "REQUEST_INSTALL_PACKAGES", "allow")
        launch()
        wait_for("Update to", "u1-update-offered")
        tap(lambda n: label(n).strip() == "update now")
        wait_for("want to install", "u2-android-asks", timeout=90)
        tap(lambda n: label(n).strip() in ("install", "update"))
        time.sleep(6)
        shot("u3-after-install")
        if not any("test build" in label(n) for n in nodes()[0]):
            tap(lambda n: label(n).strip() in ("done", "ok", "close"))
        wait_for("installed from a test build", "u4-refusal-explained", timeout=20)
        print("ALL PASS (update)")
        sys.exit(0)

    # Video of a cold start, to judge the loading animation. The CI emulator turns animations off.
    adb("shell", "settings", "put", "global", "animator_duration_scale", "1")
    recorder = subprocess.Popen(["adb", "shell", "screenrecord", "--time-limit", "10", "--size", "540x1200", "/sdcard/launch.mp4"])
    time.sleep(1)
    launch()
    recorder.wait(timeout=60)
    adb("pull", "/sdcard/launch.mp4", f"{OUT}/launch.mp4", check=False)
    adb("shell", "settings", "put", "global", "animator_duration_scale", "0")
    wait_for("Enter the ring", "1-login-screen")
    login("nobody@example.com", "wrong-password-1")
    wait_for("Invalid login credentials", "2-wrong-password")
    if not EMAIL:
        print("PASS (login test skipped: no SMOKE_EMAIL)")
        sys.exit(0)

    launch()
    wait_for("Enter the ring", "3-login-screen")
    login(EMAIL, PASSWORD)
    wait_for("Discover", "4-signed-in")
    # Each marker exists only on that page, never in the tab bar.
    for i, (tab, marker) in enumerate(TABS, 5):
        tap(lambda n: label(n).strip().endswith(tab))
        wait_for(marker, f"{i}-{tab}-tab", timeout=20)
    # Theme switch (the profile tab is open): toggle to dark and check another screen.
    tap(lambda n: "switch to dark mode" in label(n))
    wait_for("switch to light mode", "9-profile-dark", timeout=20)
    tap(lambda n: label(n).strip().endswith("discover"))
    wait_for("open to sparring", "10-discover-dark", timeout=30)
    # Home screen, so the launcher icon is on camera for a visual check.
    adb("shell", "input", "keyevent", "3")
    time.sleep(4)
    shot("11-launcher-icon")
    print("ALL PASS")
finally:
    with open(f"{OUT}/logcat.txt", "wb") as f:
        f.write(adb("logcat", "-d", check=False))
