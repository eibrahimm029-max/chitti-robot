"""নাগরিক সহায়ক ব্যাকএন্ড (FastAPI) - Render-এ চালানোর জন্য।

Environment variables:
  ADMIN_SECRET     আপনার মাস্টার কি (বাধ্যতামূলক)
  GEMINI_API_KEY   Gemini API key (AI চ্যাট ও ড্রাফট সাজানোর জন্য)
  GEMINI_MODEL     ঐচ্ছিক, ডিফল্ট gemini-2.5-flash
  ALLOWED_ORIGINS  আপনার সাইটের লিংক, কমা দিয়ে আলাদা (যেমন https://mysite.netlify.app)। ডিফল্ট *
  FIREBASE_URL     ঐচ্ছিক, Realtime Database লিংক (যেমন https://xxx-default-rtdb.firebaseio.com)
  FIREBASE_SECRET  ঐচ্ছিক, Database secret (ডাটা স্থায়ী রাখতে)
"""
import hmac
import json
import os
import re
import threading
import time
from pathlib import Path
from typing import Optional

import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

ADMIN_SECRET = os.environ.get("ADMIN_SECRET", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
FIREBASE_URL = os.environ.get("FIREBASE_URL", "").rstrip("/")
FIREBASE_SECRET = os.environ.get("FIREBASE_SECRET", "")
DATA_FILE = Path(os.environ.get("DATA_FILE", "items.json"))

app = FastAPI(title="Nagorik Sohayok API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Admin-Key"],
)

CATS = {"emergency", "doctor", "transport", "gov"}
lock = threading.Lock()


class Item(BaseModel):
    id: str = Field(max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    cat: str
    sub: Optional[str] = Field(default="other", max_length=20)
    bn: str = Field(default="", max_length=120)
    en: str = Field(default="", max_length=120)
    d: str = Field(default="", max_length=600)
    ph: str = Field(default="", max_length=40)
    link: str = Field(default="", max_length=300)


class PublishBody(BaseModel):
    item: Item


class IdBody(BaseModel):
    id: str = Field(max_length=40)


class ChatBody(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    lang: str = "bn"


class DraftBody(BaseModel):
    item: dict


# ---------- auth ----------
_fails = {"n": 0, "until": 0.0}


def require_admin(key: Optional[str]):
    if not ADMIN_SECRET:
        raise HTTPException(503, "ADMIN_SECRET is not set on the server")
    if time.time() < _fails["until"]:
        raise HTTPException(429, "Too many attempts, wait a minute")
    if not key or not hmac.compare_digest(key.encode(), ADMIN_SECRET.encode()):
        _fails["n"] += 1
        if _fails["n"] >= 5:
            _fails["n"], _fails["until"] = 0, time.time() + 60
        time.sleep(1)
        raise HTTPException(401, "Unauthorized")
    _fails["n"] = 0


# ---------- storage (Firebase if configured, else a local JSON file) ----------
def load_items() -> list:
    if FIREBASE_URL:
        params = {"auth": FIREBASE_SECRET} if FIREBASE_SECRET else {}
        r = httpx.get(f"{FIREBASE_URL}/items.json", params=params, timeout=10)
        r.raise_for_status()
        data = r.json() or []
        return data if isinstance(data, list) else list(data.values())
    if DATA_FILE.exists():
        try:
            return json.loads(DATA_FILE.read_text(encoding="utf-8"))
        except ValueError:
            return []
    return []


def save_items(items: list):
    if FIREBASE_URL:
        params = {"auth": FIREBASE_SECRET} if FIREBASE_SECRET else {}
        httpx.put(f"{FIREBASE_URL}/items.json", params=params, json=items, timeout=10).raise_for_status()
    else:
        DATA_FILE.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")


def clean(item: Item) -> dict:
    if item.cat not in CATS:
        raise HTTPException(422, "Bad category")
    d = item.model_dump()
    if d["link"]:
        if not re.match(r"^https://", d["link"]):
            raise HTTPException(422, "Link must start with https://")
        if item.cat == "gov" and not re.match(r"^https://([a-z0-9-]+\.)*[a-z0-9-]+\.gov\.bd(/|$)", d["link"], re.I):
            raise HTTPException(422, "Government link must be .gov.bd")
    if not (d["bn"].strip() or d["en"].strip()):
        raise HTTPException(422, "Title required")
    return d


# ---------- Gemini ----------
async def gemini(prompt: str, system: str = "", as_json: bool = False) -> str:
    if not GEMINI_API_KEY:
        raise HTTPException(503, "GEMINI_API_KEY is not set")
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 700}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if as_json:
        body["generationConfig"]["responseMimeType"] = "application/json"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    async with httpx.AsyncClient(timeout=25) as c:
        r = await c.post(url, headers={"x-goog-api-key": GEMINI_API_KEY}, json=body)
    if r.status_code != 200:
        raise HTTPException(502, "AI service error")
    try:
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError):
        raise HTTPException(502, "AI returned no answer")


SYSTEM = (
    "You are 'Nagorik Sohayok', a helpful assistant for people in Bangladesh. Reply in the same language the user writes "
    "(Bangla or English), in short plain sentences. Help with: age, land unit (shotok, katha, bigha) and loan/savings "
    "calculations, local emergency numbers, doctors, transport, and government services (NID, passport, birth registration, "
    "driving license). Rules: never invent phone numbers, fees or dates; if unsure, say so and point to the official .gov.bd "
    "website. Warn users not to share NID, passport or payment details with brokers or non-.gov.bd sites. Do not give medical "
    "diagnosis; for emergencies tell them to call 999."
)


# ---------- routes ----------
@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/items")
def items():
    try:
        return {"items": load_items()}
    except Exception:
        return {"items": []}


@app.post("/api/admin/check")
def admin_check(x_admin_key: Optional[str] = Header(default=None)):
    require_admin(x_admin_key)
    return {"ok": True}


@app.post("/api/chat")
async def chat(body: ChatBody):
    reply = await gemini(body.message, SYSTEM)
    return {"reply": reply}


@app.post("/api/draft")
async def draft(body: DraftBody, x_admin_key: Optional[str] = Header(default=None)):
    require_admin(x_admin_key)
    item = body.item
    prompt = (
        "Tidy this directory item for a Bangladesh citizen-help website. Keep facts exactly as given; do NOT invent or change "
        "phone numbers, times, prices or links. Fix spelling and spacing, fill the missing Bangla or English title by "
        "translating the other, and write a short clear description. Return only JSON with keys bn, en, d, ph, link.\n"
        + json.dumps({k: item.get(k, "") for k in ("bn", "en", "d", "ph", "link")}, ensure_ascii=False)
    )
    try:
        out = json.loads(await gemini(prompt, as_json=True))
        merged = {**item, **{k: str(out.get(k, item.get(k, "")))[:600] for k in ("bn", "en", "d")}}
        merged["ph"], merged["link"] = item.get("ph", ""), item.get("link", "")  # never let AI touch these
        return {"item": merged}
    except (ValueError, HTTPException):
        return {"item": item}


@app.post("/api/publish")
def publish(body: PublishBody, x_admin_key: Optional[str] = Header(default=None)):
    require_admin(x_admin_key)
    d = clean(body.item)
    with lock:
        cur = [i for i in load_items() if i.get("id") != d["id"]]
        cur.insert(0, d)
        save_items(cur)
    return {"ok": True}


@app.post("/api/unpublish")
def unpublish(body: IdBody, x_admin_key: Optional[str] = Header(default=None)):
    require_admin(x_admin_key)
    with lock:
        save_items([i for i in load_items() if i.get("id") != body.id])
    return {"ok": True}
