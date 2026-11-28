"""Iteration 4: model selection per profile, screenshot vision on /api/answer, /api/live state, extension zip.
Profile is REAL user data: backed up before any PUT and restored exactly in finally."""
import base64
import io
import json
import os
import threading
import time
import zipfile

import pytest
import requests
from dotenv import load_dotenv
from PIL import Image, ImageDraw, ImageFont

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


def stream(question, screenshot=None, timeout=120):
    body = {"question": question, "context": [], "save": False}
    if screenshot:
        body["screenshot"] = screenshot
    t0 = time.time()
    r = requests.post(f"{API}/answer", json=body, stream=True, timeout=timeout)
    assert r.status_code == 200, r.text
    deltas, done, error, ttft = [], False, None, None
    for line in r.iter_lines(decode_unicode=True):
        if not line or not line.startswith("data: "):
            continue
        msg = json.loads(line[6:])
        if "delta" in msg:
            if ttft is None:
                ttft = time.time() - t0
            deltas.append(msg["delta"])
        if msg.get("error"):
            error = msg["error"]
        if msg.get("done"):
            done = True
    return "".join(deltas), deltas, done, error, ttft


def exercise_image():
    img = Image.new("RGB", (1280, 720), "white")
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 40)
    except Exception:
        font = ImageFont.load_default()
    lines = ["Exercice 3 :", "Ecrire une fonction Python palindrome(s)", "qui renvoie True si la chaine s",
             "se lit pareil dans les deux sens.", "Exemple : palindrome('kayak') -> True"]
    for i, l in enumerate(lines):
        d.text((60, 80 + i * 90), l, fill="black", font=font)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=80)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


@pytest.fixture(scope="module")
def profile_backup():
    p = requests.get(f"{API}/profile", timeout=15).json()
    yield p
    requests.put(f"{API}/profile", json=p, timeout=15)
    assert requests.get(f"{API}/profile", timeout=15).json() == p


# --- Profile model field ---
def test_profile_has_model(profile_backup):
    assert profile_backup.get("model") in ("gpt-5.6-terra", "gpt-5.6-luna", "claude-sonnet-5-5", "claude-opus-5-5", "gpt-5.5", "gpt-6-luna")


# --- Default model streaming ---
def test_default_model_streams(profile_backup):
    text, deltas, done, error, ttft = stream("Qu'est-ce qui vous motive dans ce poste ?")
    print("default TTFT", ttft, "len", len(text))
    assert error is None and done and len(deltas) > 1 and len(text) > 40


# --- Each alternative model streams (PUT then restore) ---
@pytest.mark.parametrize("model", ["gpt-6-luna", "gpt-5.5", "claude-opus-5-5"])
def test_model_switch_streams(profile_backup, model):
    try:
        r = requests.put(f"{API}/profile", json={**profile_backup, "model": model}, timeout=15)
        assert r.status_code == 200 and r.json()["model"] == model
        assert requests.get(f"{API}/profile", timeout=15).json()["model"] == model
        text, deltas, done, error, ttft = stream("Quelles sont vos qualités principales ?")
        print(model, "TTFT", ttft, "len", len(text), text[:120])
        assert error is None, error
        assert done and len(text) > 30
    finally:
        requests.put(f"{API}/profile", json=profile_backup, timeout=15)
    assert requests.get(f"{API}/profile", timeout=15).json() == profile_backup


def test_unknown_model_falls_back(profile_backup):
    try:
        requests.put(f"{API}/profile", json={**profile_backup, "model": "bogus-model"}, timeout=15)
        text, _, done, error, _ = stream("Bonjour, vous allez bien ?")
        assert error is None and done and text
    finally:
        requests.put(f"{API}/profile", json=profile_backup, timeout=15)


# --- Vision: screenshot ---
def test_screenshot_vision(profile_backup):
    text, _, done, error, ttft = stream("Réponds à la question ou à l'exercice affiché à l'écran.", exercise_image())
    print("vision TTFT", ttft, text[:400])
    assert error is None and done
    low = text.lower()
    assert "palindrome" in low or "kayak" in low or "[::-1]" in text or "inverse" in low or "envers" in low


def test_invalid_screenshot_no_500(profile_backup):
    r = requests.post(f"{API}/answer", json={"question": "Test", "save": False, "screenshot": "data:image/jpeg;base64,!!notbase64"},
                      stream=True, timeout=60)
    assert r.status_code == 200
    body = r.text
    assert "error" in body or "done" in body


# --- /api/live ---
def test_live_reflects_streaming(profile_backup):
    states = []
    q = "Parlez-moi d'un projet dont vous êtes fier."
    th = threading.Thread(target=lambda: states.append(stream(q)))
    th.start()
    seen_streaming = False
    for _ in range(60):
        live = requests.get(f"{API}/live", timeout=10).json()
        assert set(live) >= {"question", "answer", "streaming", "updated"}
        if live["question"] == q and live["streaming"] and live["answer"]:
            seen_streaming = True
            break
        time.sleep(0.5)
    th.join()
    live = requests.get(f"{API}/live", timeout=10).json()
    assert seen_streaming
    assert live["question"] == q and live["streaming"] is False
    assert live["answer"] == states[0][0]


# --- Extension zip ---
def test_extension_zip():
    r = requests.get(f"{BASE_URL}/souffleur-extension.zip", timeout=15)
    assert r.status_code == 200 and "zip" in r.headers["content-type"]
    z = zipfile.ZipFile(io.BytesIO(r.content))
    names = set(z.namelist())
    for f in ("manifest.json", "content.js", "background.js", "popup.html", "popup.js"):
        assert f"souffleur-extension/{f}" in names
    bg = z.read("souffleur-extension/background.js").decode()
    assert BASE_URL in bg and "__BACKEND_URL__" not in bg
    json.loads(z.read("souffleur-extension/manifest.json"))
