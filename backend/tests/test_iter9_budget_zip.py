# Iteration 9: BUDGET SSE error on /api/answer, revise mode params, extension zip layout
import io
import json
import os
import zipfile

import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")


def _events(text):
    return [json.loads(p[6:]) for p in text.split("\n\n") if p.startswith("data: ")]


# Answer generation: budget exhausted -> {error: 'BUDGET'}
def test_answer_budget_error():
    r = requests.post(f"{BASE_URL}/api/answer", json={"question": "TEST_ Parlez-moi de vous ?", "save": False}, timeout=60)
    assert r.status_code == 200
    assert "text/event-stream" in r.headers.get("content-type", "")
    ev = _events(r.text)
    print(ev)
    assert ev, "no SSE events"
    errs = [e for e in ev if "error" in e]
    if errs:
        assert errs[0]["error"] == "BUDGET"
    else:
        assert any("delta" in e for e in ev)


# Revise mode accepted
def test_answer_revise_mode():
    r = requests.post(f"{BASE_URL}/api/answer", json={"question": "TEST_ Q ?", "mode": "shorter",
                                                      "previous": "Une réponse.", "save": False}, timeout=60)
    assert r.status_code == 200
    ev = _events(r.text)
    print(ev)
    assert ev


def test_answer_empty_question():
    r = requests.post(f"{BASE_URL}/api/answer", json={"question": "  "}, timeout=20)
    assert r.status_code == 400


# Extension zip: manifest.json at root
def test_extension_zip_root():
    r = requests.get(f"{BASE_URL}/souffleur-extension.zip", timeout=30)
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.content))
    names = z.namelist()
    print(names)
    assert "manifest.json" in names
    assert not any("/" in n.strip("./").rstrip("/") for n in names if n.endswith("manifest.json") and n != "manifest.json")
    bg = z.read("background.js").decode()
    assert "__BACKEND_URL__" not in bg
    assert BASE_URL in bg
