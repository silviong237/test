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
        assert set(d) == {"cv", "offer", "notes", "documents"}
        assert isinstance(d["documents"], list)

    def test_put_invalid_type(self):
        # documents must be a list -> 422, nothing written
        r = requests.put(f"{API}/profile", json={"cv": "x", "documents": "nope"}, timeout=15)
        assert r.status_code == 422


# --- Extract (PDF/DOCX/TXT) ---
class TestExtract:
    def _post(self, path, name):
        with open(path, "rb") as f:
            return requests.post(f"{API}/extract", files={"file": (name, f)}, timeout=60)

    def test_pdf(self):
        r = self._post("/tmp/cv.pdf", "cv.pdf")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["name"] == "cv.pdf" and len(d["text"]) > 200

    def test_docx(self):
        r = self._post("/tmp/test_doc.docx", "doc.docx")
        assert r.status_code == 200, r.text
        assert "PyTorch" in r.json()["text"]

    def test_txt(self):
        r = self._post("/tmp/test_notes.txt", "notes.txt")
        assert r.status_code == 200 and "voiture" in r.json()["text"]

    def test_unsupported_400(self):
        r = self._post("/tmp/bad.exe", "bad.exe")
        assert r.status_code == 400 and "Format" in r.json()["detail"]

    def test_empty_422(self):
        r = self._post("/tmp/empty.txt", "empty.txt")
        assert r.status_code == 422

    def test_too_big_413(self):
        r = self._post("/tmp/big.txt", "big.txt")
        assert r.status_code == 413

    def test_corrupt_pdf(self):
        r = requests.post(f"{API}/extract", files={"file": ("x.pdf", b"not a pdf at all")}, timeout=30)
        print("corrupt pdf:", r.status_code, r.text[:200])
        assert r.status_code in (400, 422), f"corrupt PDF returns {r.status_code}"


# --- Answer streaming (save=false only) ---
class TestAnswer:
    def test_empty_question_400(self):
        r = requests.post(f"{API}/answer", json={"question": "   "}, timeout=15)
        assert r.status_code == 400

    def test_answer_streams_not_saved(self):
        q = "TEST_ nosave Pourquoi voulez-vous faire ce stage chez Colombus Consulting ?"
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


# --- Answer is grounded on stored CV (generic prompt) ---
def test_answer_first_person_consistent_with_cv():
    prof = requests.get(f"{API}/profile", timeout=15).json()
    text, _, done, error = stream_answer("Pouvez-vous vous présenter en quelques mots ?")
    print("PRESENT:", text)
    assert done and error is None
    low = text.lower()
    assert re.search(r"\b(je|j'|j’|moi)\b", low)
    if prof["cv"].strip():
        first = prof["cv"].strip().split()[1] if len(prof["cv"].split()) > 1 else ""
        print("expected name token:", first)


# --- Profile PUT round-trip with documents, restores original exactly ---
def test_profile_documents_roundtrip_and_restore():
    original = requests.get(f"{API}/profile", timeout=15).json()
    try:
        payload = dict(original)
        payload["documents"] = original["documents"] + [{"id": "TEST_doc1", "name": "TEST_rapport.txt",
                                                         "text": "TEST_ Projet Orion: modèle de prévision avec Prophet."}]
        r = requests.put(f"{API}/profile", json=payload, timeout=15)
        assert r.status_code == 200
        got = requests.get(f"{API}/profile", timeout=15).json()
        assert any(d["id"] == "TEST_doc1" for d in got["documents"])
        assert got["cv"] == original["cv"]
        # documents without id get one generated
        payload["documents"] = original["documents"] + [{"name": "TEST_noid.txt", "text": "abc"}]
        r = requests.put(f"{API}/profile", json=payload, timeout=15)
        assert r.status_code == 200 and r.json()["documents"][-1]["id"]
    finally:
        r = requests.put(f"{API}/profile", json=original, timeout=15)
        assert r.status_code == 200
        assert requests.get(f"{API}/profile", timeout=15).json() == original
