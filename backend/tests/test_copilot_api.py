"""Interview copilot API regression tests: profile (read-only), answer (SSE, save=false), exchanges, transcribe.
NOTE: profile PUT/reset and saved answers are NOT exercised - the DB holds the user's real profile/history."""
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
FIXTURE = Path(__file__).parent / "fixtures" / "question_fr.wav"


def stream_answer(question, context=None, save=False):
    r = requests.post(f"{API}/answer", json={"question": question, "context": context or [], "save": save},
                      stream=True, timeout=90)
    assert r.status_code == 200, r.text
    assert "text/event-stream" in r.headers.get("content-type", "")
    deltas, done, error = [], False, None
    for line in r.iter_lines(decode_unicode=True):
        if not line or not line.startswith("data: "):
            continue
        msg = json.loads(line[6:])
        if "delta" in msg:
            deltas.append(msg["delta"])
        if msg.get("error"):
            error = msg["error"]
        if msg.get("done"):
            done = True
    return "".join(deltas), deltas, done, error


def post_fixture():
    with open(FIXTURE, "rb") as f:
        return requests.post(f"{API}/transcribe", files={"audio": ("question.wav", f, "audio/wav")}, timeout=90)


# --- Health ---
def test_root():
    r = requests.get(f"{API}/", timeout=15)
    assert r.status_code == 200
    assert "ready" in r.json()["message"]


# --- Profile (read-only) ---
class TestProfile:
    def test_get_profile(self):
        r = requests.get(f"{API}/profile", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert set(d) == {"cv", "offer", "notes"}
        assert "Eiffage" in d["offer"] or "Eiffage" in d["notes"] or "Eiffage" in d["cv"]

    def test_put_invalid(self):
        r = requests.put(f"{API}/profile", json={"cv": "x"}, timeout=15)
        assert r.status_code == 422


# --- Answer streaming (save=false only) ---
class TestAnswer:
    def test_empty_question_400(self):
        r = requests.post(f"{API}/answer", json={"question": "   "}, timeout=15)
        assert r.status_code == 400

    def test_answer_streams_not_saved(self):
        q = "TEST_ nosave Pourquoi voulez-vous faire ce stage chez Eiffage ?"
        text, deltas, done, error = stream_answer(q)
        print("ANSWER:", text)
        assert error is None and done
        assert len(deltas) > 1
        assert len(text.split()) > 20
        ex = requests.get(f"{API}/exchanges", timeout=15).json()
        assert all(e["question"] != q for e in ex)

    def test_exchanges_shape(self):
        ex = requests.get(f"{API}/exchanges?limit=2", timeout=15).json()
        assert isinstance(ex, list) and len(ex) <= 2
        for e in ex:
            assert {"id", "question", "answer", "created_at"} <= set(e)
            assert "_id" not in e


# --- Transcribe (fallback chain) ---
class TestTranscribe:
    def test_tiny_file_empty(self):
        r = requests.post(f"{API}/transcribe", files={"audio": ("a.wav", b"RIFF" + b"\0" * 100, "audio/wav")}, timeout=30)
        assert r.status_code == 200 and r.json() == {"text": ""}

    def test_real_speech(self):
        r = post_fixture()
        assert r.status_code == 200, r.text
        text = r.json()["text"]
        print("TRANSCRIPT:", text)
        assert "présenter" in text.lower()

    def test_missing_field_422(self):
        r = requests.post(f"{API}/transcribe", timeout=15)
        assert r.status_code == 422

    def test_ten_sequential(self):
        results = [post_fixture() for _ in range(10)]
        codes = [r.status_code for r in results]
        print("SEQ codes:", codes)
        assert all(c == 200 for c in codes), codes
        assert all("présenter" in r.json()["text"].lower() for r in results)

    def test_five_concurrent(self):
        with ThreadPoolExecutor(max_workers=5) as ex:
            results = list(ex.map(lambda _: post_fixture(), range(5)))
        codes = [r.status_code for r in results]
        print("CONC codes:", codes, [r.json().get("text") for r in results])
        assert all(c == 200 for c in codes), codes
        assert all("présenter" in r.json()["text"].lower() for r in results)
