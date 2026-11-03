"""Interview copilot API regression tests: profile, answer (SSE), exchanges, transcribe."""
import json
import os
import re
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
FIXTURE = Path(__file__).parent / "fixtures" / "question_fr.wav"


def stream_answer(question, context=None, save=True):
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


# --- Health ---
def test_root():
    r = requests.get(f"{API}/", timeout=15)
    assert r.status_code == 200
    assert "ready" in r.json()["message"]


# --- Profile ---
class TestProfile:
    def test_get_default_profile(self):
        r = requests.get(f"{API}/profile", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert set(d) == {"cv", "offer", "notes"}
        assert "NGOUGNI" in d["cv"]
        assert "Prim'Holstein" in d["offer"]
        assert len(d["notes"]) > 10

    def test_put_then_reset(self):
        orig = requests.get(f"{API}/profile", timeout=15).json()
        try:
            payload = {"cv": "TEST_cv", "offer": "TEST_offer", "notes": "TEST_notes"}
            r = requests.put(f"{API}/profile", json=payload, timeout=15)
            assert r.status_code == 200 and r.json() == payload
            assert requests.get(f"{API}/profile", timeout=15).json() == payload
            r = requests.post(f"{API}/profile/reset", timeout=15)
            assert r.status_code == 200
            assert "NGOUGNI" in r.json()["cv"]
            assert "NGOUGNI" in requests.get(f"{API}/profile", timeout=15).json()["cv"]
        finally:
            requests.put(f"{API}/profile", json=orig, timeout=15)
            requests.post(f"{API}/profile/reset", timeout=15)

    def test_put_invalid(self):
        r = requests.put(f"{API}/profile", json={"cv": "x"}, timeout=15)
        assert r.status_code == 422


# --- Answer streaming + exchanges persistence ---
class TestAnswer:
    def test_empty_question_400(self):
        r = requests.post(f"{API}/answer", json={"question": "   "}, timeout=15)
        assert r.status_code == 400

    def test_gblup_answer_and_saved(self):
        q = "TEST_ Qu'est-ce que le GBLUP ?"
        text, deltas, done, error = stream_answer(q)
        print("GBLUP ANSWER:", text)
        assert error is None
        assert done
        assert len(deltas) > 1, "should stream multiple deltas"
        # NOTE: pure technical definitions may be impersonal ("c'est...") - first-person checked in leakage test
        assert "génomique" in text.lower() or "parenté" in text.lower() or "marqueur" in text.lower()
        assert not re.search(r"^\s*[-*•]|\*\*|^#", text, re.M), "no markdown/lists"
        words = len(text.split())
        print("words:", words, "sentences:", len(re.findall(r"[.!?]", text)))
        ex = requests.get(f"{API}/exchanges", timeout=15).json()
        assert ex[0]["question"] == q.strip()
        assert ex[0]["answer"] == text.strip()

    def test_leakage_answer_newest_first(self):
        q = "TEST_ Comment éviter la fuite de données dans votre modèle ?"
        text, _, done, error = stream_answer(q)
        print("LEAK ANSWER:", text)
        assert done and error is None
        assert re.search(r"(^|\W)(je|j'|j’)", text.lower()), "first-person expected"
        assert any(k in text.lower() for k in ("fuite", "validation", "test", "temporel", "année"))
        ex = requests.get(f"{API}/exchanges", timeout=15).json()
        assert ex[0]["question"] == q
        assert ex[0]["created_at"] >= ex[1]["created_at"]

    def test_save_false_not_persisted(self):
        q = "TEST_ nosave Quelles sont vos qualités ?"
        _, _, done, _ = stream_answer(q, save=False)
        assert done
        ex = requests.get(f"{API}/exchanges", timeout=15).json()
        assert all(e["question"] != q for e in ex)

    def test_exchanges_shape(self):
        ex = requests.get(f"{API}/exchanges?limit=2", timeout=15).json()
        assert isinstance(ex, list) and len(ex) <= 2
        for e in ex:
            assert {"id", "question", "answer", "created_at"} <= set(e)
            assert "_id" not in e


# --- Transcribe ---
class TestTranscribe:
    def test_tiny_file_empty(self):
        r = requests.post(f"{API}/transcribe", files={"audio": ("a.wav", b"RIFF" + b"\0" * 100, "audio/wav")}, timeout=30)
        assert r.status_code == 200 and r.json() == {"text": ""}

    def test_real_speech(self):
        with open(FIXTURE, "rb") as f:
            r = requests.post(f"{API}/transcribe", files={"audio": ("question.wav", f, "audio/wav")}, timeout=60)
        assert r.status_code == 200, r.text
        text = r.json()["text"]
        print("TRANSCRIPT:", text)
        assert "présenter" in text.lower()

    def test_missing_field_422(self):
        r = requests.post(f"{API}/transcribe", timeout=15)
        assert r.status_code == 422
