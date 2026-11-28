# Iteration 5: default model terra, TTFT, coherence via history injection, history export (txt/docx)
import io
import json
import os
import re
import time

import pytest
import requests
from pymongo import MongoClient

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
if not BASE_URL:
    for line in open('/app/frontend/.env'):
        if line.startswith('REACT_APP_BACKEND_URL='):
            BASE_URL = line.split('=', 1)[1].strip().rstrip('/')


def _db():
    env = dict(l.strip().split('=', 1) for l in open('/app/backend/.env') if '=' in l)
    return MongoClient(env['MONGO_URL'].strip('"'))[env['DB_NAME'].strip('"')]


Q1 = "Vous étiez combien dans l'équipe chez Atos ?"
Q2 = "Rappelez-moi, vous étiez combien déjà dans l'équipe ?"
NEG = ("je ne sais pas", "je préfère pas", "je préfère ne pas", "pas dans mon cv")


def stream(question, save=False):
    t0 = time.time()
    ttft = None
    text = ""
    with requests.post(f"{BASE_URL}/api/answer", json={"question": question, "save": save}, stream=True, timeout=90) as r:
        assert r.status_code == 200
        for line in r.iter_lines(decode_unicode=True):
            if not line or not line.startswith("data: "):
                continue
            ev = json.loads(line[6:])
            assert "error" not in ev, ev
            if "delta" in ev:
                if ttft is None and ev["delta"].strip():
                    ttft = time.time() - t0
                text += ev["delta"]
            if ev.get("done"):
                break
    return text.strip(), ttft


NUMS = {"deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7, "huit": 8, "neuf": 9, "dix": 10,
        "dizaine": 10, "douze": 12, "quinze": 15, "vingt": 20}


def numbers(t):
    t = t.lower()
    out = {int(x) for x in re.findall(r"\b(\d{1,2})\b", t)}
    out |= {v for k, v in NUMS.items() if re.search(rf"\b{k}\b", t)}
    return out


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    _db().exchanges.delete_many({"question": {"$in": [Q1, Q2]}})


class TestModels:
    def test_profile_model_default(self):
        r = requests.get(f"{BASE_URL}/api/profile")
        assert r.status_code == 200
        assert r.json()["model"] == "gpt-5.6-terra"

    def test_terra_ttft(self):
        ttfts = []
        for _ in range(3):
            text, ttft = stream("TEST_ Présentez-vous en une phrase.")
            assert len(text) > 20
            ttfts.append(ttft)
        print("TTFT terra:", ttfts)
        assert min(ttfts) < 2.5


class TestCoherence:
    def test_team_size_consistent(self):
        a1, t1 = stream(Q1, save=True)
        print("A1:", a1, t1)
        assert not any(n in a1.lower() for n in NEG)
        n1 = numbers(a1)
        assert n1, "first answer gave no number"
        time.sleep(1)
        a2, t2 = stream(Q2, save=True)
        print("A2:", a2, t2)
        assert not any(n in a2.lower() for n in NEG)
        assert numbers(a2) & n1, f"inconsistent: {n1} vs {numbers(a2)}"


class TestExport:
    def test_txt(self):
        r = requests.get(f"{BASE_URL}/api/exchanges/export", params={"format": "txt"})
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/plain")
        assert "attachment" in r.headers["content-disposition"] and ".txt" in r.headers["content-disposition"]
        n = _db().exchanges.count_documents({})
        assert r.text.count("Recruteur : ") >= n
        stamps = re.findall(r"^\[(\d{4}-\d\d-\d\d \d\d:\d\d)\]$", r.text, re.M)
        assert len(stamps) == n and stamps == sorted(stamps)

    def test_docx(self):
        from docx import Document
        r = requests.get(f"{BASE_URL}/api/exchanges/export", params={"format": "docx"})
        assert r.status_code == 200
        assert "wordprocessingml" in r.headers["content-type"]
        assert ".docx" in r.headers["content-disposition"]
        d = Document(io.BytesIO(r.content))
        rec = [p for p in d.paragraphs if p.text.startswith("Recruteur : ")]
        assert len(rec) == _db().exchanges.count_documents({})

    def test_default_format(self):
        r = requests.get(f"{BASE_URL}/api/exchanges/export")
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")

    @pytest.mark.parametrize("fmt", ["pdf", "TXT", "txt2"])
    def test_invalid(self, fmt):
        r = requests.get(f"{BASE_URL}/api/exchanges/export", params={"format": fmt})
        assert r.status_code == 422
