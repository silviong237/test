"""Iteration 6: transcribe prompt-echo strip, screenshot retry, short statements answered, live mirror."""
import json
import os
import threading
import time
from pathlib import Path

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
FIXTURE = Path(__file__).parent / "fixtures" / "question_fr.wav"


def stream(question, **extra):
    """POST /api/answer with save:false, return (text, events)."""
    body = {"question": question, "context": [], "save": False, **extra}
    r = requests.post(f"{BASE_URL}/api/answer", json=body, stream=True, timeout=90)
    assert r.status_code == 200
    text, events = "", []
    for line in r.iter_lines(decode_unicode=True):
        if line and line.startswith("data: "):
            ev = json.loads(line[6:])
            events.append(ev)
            text += ev.get("delta", "")
    return text, events


# Transcribe: fixture should be transcribed fully (no prompt-echo truncation)
def test_transcribe_fixture_full_text():
    with open(FIXTURE, "rb") as f:
        r = requests.post(f"{BASE_URL}/api/transcribe", files={"audio": ("q.wav", f, "audio/wav")}, timeout=60)
    assert r.status_code == 200
    t = r.json()["text"].lower()
    assert "présenter" in t and "mots" in t
    assert "entretien d'embauche" not in t


# Answer: invalid screenshot -> retries without image and still streams an answer
def test_invalid_screenshot_still_answers():
    text, events = stream("Quelle est votre plus grande qualité ?", screenshot="data:image/jpeg;base64,!!!notbase64###")
    assert not any("error" in e for e in events), events[-3:]
    assert any(e.get("done") for e in events)
    assert len(text.strip()) > 20


# Prompt: short statements answered naturally, not with '—'
@pytest.mark.parametrize("q", ["Bonjour", "Merci beaucoup", "D'accord, très bien."])
def test_short_statement_answered(q):
    text, events = stream(q)
    t = text.strip()
    assert t not in ("—", "-", ""), repr(t)
    assert len(t) > 5
    assert not any("error" in e for e in events)


# Live mirror: GET /api/live reflects the question/answer during and after a stream
def test_live_mirror():
    q = "TEST_LIVE Quel est votre prénom ?"
    th = threading.Thread(target=stream, args=(q,))
    th.start()
    seen_streaming = False
    for _ in range(40):
        d = requests.get(f"{BASE_URL}/api/live", timeout=10).json()
        if d["question"] == q and d["streaming"]:
            seen_streaming = True
            break
        time.sleep(0.25)
    th.join()
    d = requests.get(f"{BASE_URL}/api/live", timeout=10).json()
    assert seen_streaming
    assert d["question"] == q and d["streaming"] is False and len(d["answer"]) > 5
