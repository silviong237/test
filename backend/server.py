import asyncio
import io
import json
import logging
import os
import uuid
from contextlib import suppress
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException, Query
from fastapi.responses import StreamingResponse, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from pymongo import DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone, ImageContent
from emergentintegrations.llm.openai import OpenAISpeechToText

from defaults import SYSTEM_TEMPLATE, REVISE_MODES
from docreader import extract_text

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
LLM_KEY = os.environ['EMERGENT_LLM_KEY']

INDEXES: dict[str, list[IndexModel]] = {
    "exchanges": [IndexModel([("created_at", DESCENDING)], name="created_desc")],
}

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s): %s", collection, exc)

app = FastAPI()
api = APIRouter(prefix="/api")

STT_MARKER = "Entretien d'embauche."
HALLUCINATIONS = ("sous-titr", "amara", "merci d'avoir regardé", "abonnez-vous", "radio-canada", "merci à tous",
                  "thanks for watching", "♪")


class Document(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    text: str


class Profile(BaseModel):
    cv: str = ""
    offer: str = ""
    notes: str = ""
    documents: List[Document] = []
    model: str = "gpt-5.6-terra"


MODELS = {
    "gpt-5.6-terra": "openai",
    "gpt-5.6-luna": "openai",
    "claude-sonnet-5-5": "anthropic",
    "claude-opus-5-5": "anthropic",
    "gpt-5.5": "openai",
    "gpt-6-luna": "openai",
}
LIVE = {"question": "", "answer": "", "streaming": False, "updated": ""}


class Exchange(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    question: str
    answer: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class AnswerRequest(BaseModel):
    question: str
    context: List[str] = []
    save: bool = True
    mode: Optional[str] = None
    previous: Optional[str] = None
    screenshot: Optional[str] = None


async def get_profile_doc() -> Profile:
    doc = await db.profile.find_one({"_id": "default"})
    if not doc:
        return Profile()
    doc.pop("_id")
    return Profile(**doc)


def stt_prompt(p: Profile) -> str:
    return f"{STT_MARKER} {p.offer[:300]}".replace("\n", " ")


def system_prompt(p: Profile) -> str:
    docs = "\n\n".join(f"--- {d.name} ---\n{d.text[:20000]}" for d in p.documents) or "(aucun)"
    return SYSTEM_TEMPLATE.format(cv=p.cv[:15000] or "(non fourni)", offer=p.offer[:15000] or "(non fournie)",
                                  notes=p.notes[:10000] or "(aucune)", documents=docs)


@api.get("/")
async def root():
    return {"message": "Interview copilot ready"}


@api.get("/profile", response_model=Profile)
async def read_profile():
    return await get_profile_doc()


@api.put("/profile", response_model=Profile)
async def update_profile(p: Profile):
    await db.profile.update_one({"_id": "default"}, {"$set": p.model_dump()}, upsert=True)
    return p


@api.post("/profile/reset", response_model=Profile)
async def reset_profile():
    await db.profile.delete_one({"_id": "default"})
    return await get_profile_doc()


@api.post("/extract")
async def extract(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Fichier trop volumineux (15 Mo max)")
    try:
        text = extract_text(file.filename or "", data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error("extract failed: %s", e)
        raise HTTPException(status_code=400, detail="Fichier illisible ou corrompu")
    if not text.strip():
        raise HTTPException(status_code=422, detail="Aucun texte lisible dans ce fichier")
    return {"name": file.filename, "text": text}


@api.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    data = await audio.read()
    if len(data) < 2000:
        return {"text": ""}
    stt = OpenAISpeechToText(api_key=LLM_KEY)
    prompt = stt_prompt(await get_profile_doc())
    res = None
    for model in ("gpt-4o-transcribe", "gpt-4o-mini-transcribe", "whisper-1"):
        buf = io.BytesIO(data)
        buf.name = audio.filename or "audio.wav"
        try:
            res = await asyncio.wait_for(stt.transcribe(file=buf, model=model, response_format="json",
                                                        language="fr", prompt=prompt, temperature=0.0), timeout=8)
            break
        except Exception as e:
            logger.error("transcribe failed with %s: %s", model, e)
    if res is None:
        raise HTTPException(status_code=502, detail="Transcription échouée")
    text = (res.text or "").strip()
    text = text.replace(prompt, "").replace(STT_MARKER, "").strip()
    logger.info("transcript (%d bytes): %r", len(data), text[:200])
    if not text or any(h in text.lower() for h in HALLUCINATIONS):
        text = ""
    return {"text": text}


@api.post("/answer")
async def answer(req: AnswerRequest):
    question = req.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question vide")
    profile = await get_profile_doc()
    since = (datetime.now(timezone.utc) - timedelta(hours=3)).isoformat()
    session = await db.settings.find_one({"_id": "session"})
    if session and session["started_at"] > since:
        since = session["started_at"]
    recent = await db.exchanges.find({"created_at": {"$gte": since}}, {"_id": 0}).sort("created_at", -1).limit(30).to_list(30)
    history = "\n".join(f"Recruteur : {e['question']}\nCandidat : {e['answer']}" for e in reversed(recent))
    ctx = "\n".join(req.context[-3:])
    screen_note = ("\n\nUne capture de l'écran partagé est jointe : si la question porte sur ce qui est affiché "
                   "(exercice, test, QCM, code, schéma, question écrite, slide), appuie-toi dessus et donne directement la réponse "
                   "avec une courte justification. Ne décris jamais d'action (pas de « je vais faire défiler », « je vais regarder ») : "
                   "si une partie est coupée, réponds au mieux avec ce qui est visible. Sinon ignore la capture."
                   if req.screenshot else "")
    prompt = (f"Échanges précédents de l'entretien :\n{history or '(début de l’entretien)'}\n\n"
              f"Ce qui vient d'être dit juste avant :\n{ctx or '(rien)'}\n\n"
              f"Le recruteur dit maintenant : « {question} »{screen_note}\n\nRéponse orale du candidat :")
    revise = req.mode in REVISE_MODES and bool(req.previous)
    if revise:
        prompt = (f"Échanges précédents de l'entretien :\n{history or '(début de l’entretien)'}\n\n"
                  f"Question du recruteur : « {question} »\nRéponse actuelle du candidat : « {req.previous} »\n\n"
                  f"{REVISE_MODES[req.mode]}\n\nNouvelle réponse orale du candidat :")
    model = profile.model if profile.model in MODELS else "gpt-5.6-terra"
    images = [ImageContent(image_base64=req.screenshot.split(",")[-1])] if req.screenshot else None

    async def stream(imgs):
        c = LlmChat(api_key=LLM_KEY, session_id=str(uuid.uuid4()),
                    system_message=system_prompt(profile)).with_model(MODELS[model], model)
        async for ev in c.stream_message(UserMessage(text=prompt, file_contents=imgs)):
            if isinstance(ev, TextDelta):
                yield ev.content
            elif isinstance(ev, StreamDone):
                break

    async def gen():
        full = ""
        LIVE.update(question=question, answer="", streaming=True, updated=datetime.now(timezone.utc).isoformat())
        try:
            for attempt, imgs in enumerate([images, None] if images else [None, None]):
                try:
                    async for content in stream(imgs):
                        delta = content.replace('`', '').replace('**', '')
                        full += delta
                        LIVE["answer"] = full
                        yield f"data: {json.dumps({'delta': delta})}\n\n"
                    break
                except Exception as e:
                    logger.error("answer failed (attempt %d): %s", attempt + 1, e)
                    if "Budget has been exceeded" in str(e):
                        yield f"data: {json.dumps({'error': 'BUDGET'})}\n\n"
                        return
                    if full or attempt == 1:
                        yield f"data: {json.dumps({'error': 'Génération échouée'})}\n\n"
                        return
        finally:
            LIVE.update(streaming=False, updated=datetime.now(timezone.utc).isoformat())
        final = full.strip()
        if req.save and final and final not in ("—", "-"):
            latest = await db.exchanges.find_one({"question": question}, sort=[("created_at", -1)]) if revise else None
            if latest:
                await db.exchanges.update_one({"_id": latest["_id"]}, {"$set": {"answer": final}})
            else:
                await db.exchanges.insert_one(Exchange(question=question, answer=final).model_dump())
        yield f"data: {json.dumps({'done': True})}\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@api.get("/live")
async def live():
    return LIVE


@api.post("/session/new")
async def new_session():
    started = datetime.now(timezone.utc).isoformat()
    await db.settings.update_one({"_id": "session"}, {"$set": {"started_at": started}}, upsert=True)
    LIVE.update(question="", answer="", streaming=False, updated=started)
    return {"started_at": started}


@api.get("/exchanges/export")
async def export_exchanges(format: str = Query("txt", pattern="^(txt|docx)$")):
    docs = await db.exchanges.find({}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if format == "docx":
        from docx import Document as DocxDocument
        d = DocxDocument()
        d.add_heading("Historique de l'entretien", 0)
        for e in docs:
            d.add_paragraph(e["created_at"][:16].replace("T", " "), style="Caption")
            d.add_paragraph().add_run(f"Recruteur : {e['question']}").bold = True
            d.add_paragraph(f"Réponse : {e['answer']}")
        buf = io.BytesIO()
        d.save(buf)
        return Response(buf.getvalue(), headers={"Content-Disposition": f'attachment; filename="entretien-{stamp}.docx"'},
                        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    lines = [f"[{e['created_at'][:16].replace('T', ' ')}]\nRecruteur : {e['question']}\nRéponse : {e['answer']}\n" for e in docs]
    return Response("\n".join(lines) or "Aucun échange.", media_type="text/plain; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="entretien-{stamp}.txt"'})


@api.get("/exchanges", response_model=List[Exchange])
async def list_exchanges(limit: int = Query(50, ge=1, le=200)):
    docs = await db.exchanges.find({}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    return [Exchange(**d) for d in docs]


@api.delete("/exchanges")
async def clear_exchanges():
    await db.exchanges.delete_many({})
    return {"ok": True}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True,
                   allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())


@app.on_event("shutdown")
async def shutdown():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
