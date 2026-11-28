import asyncio
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
import time
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from google import genai
from google.genai import types
import requests

try:
    from cryptography.fernet import Fernet, InvalidToken
    FERNET_AVAILABLE = True
except Exception:
    FERNET_AVAILABLE = False
    InvalidToken = Exception

try:
    import edge_tts
    EDGE_TTS_AVAILABLE = True
except Exception:
    EDGE_TTS_AVAILABLE = False

MOVIEPY_V2 = False
MOVIEPY_AVAILABLE = False
try:
    from moviepy import (
        AudioFileClip,
        ColorClip,
        CompositeAudioClip,
        VideoFileClip,
        concatenate_videoclips,
    )
    MOVIEPY_AVAILABLE = True
    MOVIEPY_V2 = True
except Exception:
    try:
        from moviepy.editor import (
            AudioFileClip,
            ColorClip,
            CompositeAudioClip,
            VideoFileClip,
            concatenate_videoclips,
        )
        MOVIEPY_AVAILABLE = True
        MOVIEPY_V2 = False
    except Exception:
        MOVIEPY_AVAILABLE = False

app = Flask(__name__, static_folder=".", static_url_path="")
CORS(app)

OUTPUT_DIR = "outputs"
VAULT_DIR = "vault_files"
SFX_DIR = "assets/sfx"
os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(VAULT_DIR, exist_ok=True)
os.makedirs(SFX_DIR, exist_ok=True)

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
YOUTUBE_API_KEY = os.environ.get("YOUTUBE_API_KEY")
PIXVERSE_API_KEY = os.environ.get("PIXVERSE_API_KEY")
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY")
PEXELS_API_KEY = os.environ.get("PEXELS_API_KEY")
MASTER_KEY = os.environ.get("MASTER_KEY") or os.environ.get("LINK_SECRET_KEY")
FIREBASE_DB_URL = (os.environ.get("FIREBASE_DB_URL") or "").rstrip("/")

GEMINI_PRIMARY_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")
GEMINI_FALLBACK_MODEL = os.environ.get("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")
client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

ALLOWED_DURATIONS = (5, 10)
ALLOWED_UPLOAD_EXTS = {".mp4", ".mov", ".webm", ".mp3", ".wav", ".jpg", ".jpeg", ".png"}

VOICE_MAP = {
    "Bengali Female": "bn-BD-NabanitaNeural",
    "Bengali Male": "bn-BD-PradeepNeural",
    "English": "en-US-AriaNeural",
}

MEDIA_VAULT_CACHE = {}
NEURON_VAULT_RECORDS = []
LATEST_STOCK_LOCKED_URLS = []

STATE_LOCK = threading.Lock()
RATE_TRACKER = {}

LIVE_MONITOR = {
    "sync_state": "IDLE",
    "current_stage": "IDLE",
    "stage_label_bn": "প্রস্তুত (IDLE)",
    "active_task": None,
    "last_sync_at": None,
    "total_requests": 0,
    "successful_ops": 0,
    "fallback_events": 0,
    "last_error": None,
    "recent_events": [],
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _now_clock_bd() -> str:
    return datetime.now().strftime("%H:%M:%S")


def normalize_language(lang: str | None) -> str:
    val = (lang or "").strip()
    if val == "Bengali Male":
        return "Bengali Male"
    if val.lower() == "english":
        return "English"
    return "Bengali Female"


def normalize_clip_seconds(val) -> int:
    try:
        if isinstance(val, str):
            m = re.search(r"\d+", val)
            n = int(m.group(0)) if m else 5
        else:
            n = int(val)
    except Exception:
        return 5
    return 10 if n >= 8 else 5


def make_neuron_token(label: str, tags: list[str]) -> str:
    clean_tags = [
        re.sub(r"[^a-z0-9_]+", "_", t.strip().lower()).strip("_")
        for t in (tags or [])
        if t and t.strip()
    ]
    seed = f"{label}|{'|'.join(sorted(set(clean_tags)))}|{time.time_ns()}"
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:10].upper()
    prefix = (clean_tags[0][:6] if clean_tags else "NRN").upper()
    return f"NRN-{prefix}-{digest}"


def push_live_event(source: str, target: str, status: str, detail: str, is_fallback: bool = False):
    clock_str = _now_clock_bd()
    with STATE_LOCK:
        LIVE_MONITOR["last_sync_at"] = _now_iso()
        if is_fallback:
            LIVE_MONITOR["fallback_events"] += 1
        if status == "OK":
            LIVE_MONITOR["successful_ops"] += 1
        elif status == "ERROR":
            LIVE_MONITOR["last_error"] = detail

        LIVE_MONITOR["recent_events"].insert(0, {
            "time": _now_iso(),
            "clock": clock_str,
            "from": source,
            "to": target,
            "status": status,
            "detail": f"[{clock_str}] {detail}",
        })
        LIVE_MONITOR["recent_events"] = LIVE_MONITOR["recent_events"][:30]


def set_live_stage(stage_code: str, stage_label_bn: str, task_name: str | None = None, count_request: bool = False):
    clock_str = _now_clock_bd()
    with STATE_LOCK:
        LIVE_MONITOR["current_stage"] = stage_code
        LIVE_MONITOR["stage_label_bn"] = f"{stage_label_bn} ({clock_str})" if stage_code != "IDLE" else stage_label_bn
        LIVE_MONITOR["sync_state"] = "IDLE" if stage_code == "IDLE" else "PROCESSING"
        LIVE_MONITOR["active_task"] = task_name
        LIVE_MONITOR["last_sync_at"] = _now_iso()
        if count_request:
            LIVE_MONITOR["total_requests"] += 1


def check_firewall(require_master: bool = False, limit_per_min: int = 40) -> tuple[bool, str | None]:
    ip = request.headers.get("X-Forwarded-For", request.remote_addr or "unknown").split(",")[0].strip()
    now = time.time()
    with STATE_LOCK:
        hits = [t for t in RATE_TRACKER.get(ip, []) if now - t < 60]
        if len(hits) >= limit_per_min:
            return False, "অতিরিক্ত রিকোয়েস্ট পাঠানো হয়েছে; অনুগ্রহ করে ১ মিনিট পর চেষ্টা করুন।"
        hits.append(now)
        RATE_TRACKER[ip] = hits

    if require_master and MASTER_KEY:
        provided = request.headers.get("X-Master-Key") or (request.get_json(silent=True) or {}).get("master_key")
        if provided != MASTER_KEY:
            return False, "ফায়ারওয়াল ব্লক: সঠিক Master Key প্রয়োজন।"
    return True, None


def _get_fernet(custom_key: str | None = None):
    secret = (custom_key or MASTER_KEY or "").strip()
    if not FERNET_AVAILABLE or not secret:
        return None
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
    return Fernet(key)


def encrypt_payload(payload_obj, custom_key: str | None = None) -> dict:
    raw_bytes = json.dumps(payload_obj, ensure_ascii=False).encode("utf-8")
    digest = hashlib.sha256(raw_bytes).hexdigest()[:16]
    fernet = _get_fernet(custom_key)
    if fernet:
        token = fernet.encrypt(raw_bytes).decode("utf-8")
        return {"ok": True, "cipher": "fernet-sha256", "id": digest, "data": token}
    encoded = base64.urlsafe_b64encode(raw_bytes).decode("utf-8")
    return {"ok": True, "cipher": "base64_fallback", "id": digest, "data": encoded}


def decrypt_payload(token: str, cipher: str = "fernet-sha256", custom_key: str | None = None):
    if not token:
        raise ValueError("ডিক্রিপ্ট করার মতো ডেটা দেওয়া হয়নি।")
    if cipher == "fernet-sha256":
        fernet = _get_fernet(custom_key)
        if not fernet:
            raise ValueError("সঠিক Master Key ছাড়া Fernet ডেটা ডিক্রিপ্ট করা যাবে না।")
        try:
            raw = fernet.decrypt(token.encode("utf-8"))
            return json.loads(raw.decode("utf-8"))
        except InvalidToken:
            raise ValueError("Master Key ভুল অথবা এনক্রিপ্টেড ডেটা সঠিক নয়।")
    raw = base64.urlsafe_b64decode(token.encode("utf-8"))
    return json.loads(raw.decode("utf-8"))


def encrypt_link(url: str) -> dict:
    enc = encrypt_payload({"url": url})
    return {"id": enc["id"], "encrypted": enc["data"], "mode": enc["cipher"]}


def decrypt_link(token: str, mode: str = "fernet-sha256") -> str | None:
    try:
        obj = decrypt_payload(token, cipher=mode)
        if isinstance(obj, dict) and isinstance(obj.get("url"), str):
            return obj["url"]
    except Exception:
        pass
    return None


def _sync_vault_to_firebase(record: dict) -> None:
    if not FIREBASE_DB_URL or not record.get("id"):
        return
    safe_rec = {k: v for k, v in record.items() if k != "local_path"}
    try:
        requests.put(f"{FIREBASE_DB_URL}/chitti_neuron_vault/{record['id']}.json", json=safe_rec, timeout=8)
    except Exception:
        pass


def _delete_vault_from_firebase(item_id: str) -> None:
    if not FIREBASE_DB_URL or not item_id:
        return
    try:
        requests.delete(f"{FIREBASE_DB_URL}/chitti_neuron_vault/{item_id}.json", timeout=8)
    except Exception:
        pass


def _load_vault_from_firebase() -> None:
    if not FIREBASE_DB_URL:
        return
    try:
        resp = requests.get(f"{FIREBASE_DB_URL}/chitti_neuron_vault.json", timeout=8)
        if resp.status_code == 200 and isinstance(resp.json(), dict):
            loaded = [v for v in resp.json().values() if isinstance(v, dict)]
            loaded.sort(key=lambda x: x.get("created_at", ""), reverse=True)
            with STATE_LOCK:
                existing_ids = {r.get("id") for r in NEURON_VAULT_RECORDS}
                for item in loaded:
                    if item.get("id") not in existing_ids:
                        NEURON_VAULT_RECORDS.append(item)
                        if isinstance(item.get("locked_url"), dict) and item["locked_url"].get("encrypted"):
                            LATEST_STOCK_LOCKED_URLS.append(item["locked_url"])
    except Exception:
        pass


def save_to_neuron_vault(
    kind: str,
    title: str,
    tags: list[str],
    local_path: str | None = None,
    locked_url: dict | None = None,
    meta: dict | None = None,
) -> dict:
    clean_tags = [t.strip().lower() for t in (tags or []) if t and t.strip()]
    item_id = hashlib.sha256(f"{kind}:{title}:{time.time_ns()}".encode("utf-8")).hexdigest()[:12]
    neuron_token = make_neuron_token(title, clean_tags or [kind])
    file_url = None
    if local_path:
        norm_p = local_path.replace("\\", "/")
        if norm_p.startswith(f"{OUTPUT_DIR}/"):
            file_url = f"/{OUTPUT_DIR}/{os.path.basename(local_path)}"
        elif norm_p.startswith(f"{VAULT_DIR}/"):
            file_url = f"/{VAULT_DIR}/{os.path.basename(local_path)}"

    record = {
        "id": item_id,
        "neuron_token": neuron_token,
        "kind": kind,
        "title": title,
        "tags": clean_tags,
        "local_path": local_path,
        "file_url": file_url,
        "locked_url": locked_url,
        "weight": 1,
        "created_at": _now_iso(),
        "meta": meta or {},
    }
    with STATE_LOCK:
        NEURON_VAULT_RECORDS.insert(0, record)
        NEURON_VAULT_RECORDS[:] = NEURON_VAULT_RECORDS[:150]
    _sync_vault_to_firebase(record)
    push_live_event("NeuronVault", "Firebase+Local", "OK", f"সেভ হয়েছে: {title} ({neuron_token})")
    return record


def match_neuron_clips(required_tags: list[str], limit: int = 4) -> list[dict]:
    req_set = {t.strip().lower() for t in (required_tags or []) if t and t.strip()}
    with STATE_LOCK:
        pool = [r for r in NEURON_VAULT_RECORDS if r.get("kind") in ("video", "upload")]

    scored = []
    for r in pool:
        r_tags = set(r.get("tags") or [])
        overlap = len(req_set.intersection(r_tags))
        score = overlap * 10 + int(r.get("weight") or 1)
        if score > 0 or not req_set:
            scored.append((score, r))

    scored.sort(key=lambda x: x[0], reverse=True)
    matched = [item for _, item in scored[:limit]]
    if matched:
        tokens = ", ".join(m["neuron_token"] for m in matched[:2])
        push_live_event("NeuronMatcher", "PartAssembler", "OK", f"ভল্ট থেকে ম্যাচ: {tokens}")
    return matched


class MasterBrainNeuralEngine:
    def route_category(self, niche: str, topic: str) -> str:
        text = f"{niche} {topic}".lower()
        if any(w in text for w in ["nasa", "space", "planet", "rocket", "satellite", "গ্রহ", "রকেট", "মহাকাশ"]):
            return "science_space"
        return "tech_cinematic"

    def search_nasa_library(self, query: str, media_type: str = "video", limit: int = 2) -> list:
        clean_q = (query or "space nebula").strip()
        cache_key = f"nasa:{media_type}:{clean_q.lower()}:{limit}"
        if cache_key in MEDIA_VAULT_CACHE:
            return MEDIA_VAULT_CACHE[cache_key]

        results = []
        try:
            push_live_event("MasterBrain", "NASA_API", "SYNCING", f"NASA সার্চ: {clean_q}")
            resp = requests.get(
                "https://images-api.nasa.gov/search",
                params={"q": clean_q, "media_type": media_type},
                timeout=12,
            )
            resp.raise_for_status()
            items = resp.json().get("collection", {}).get("items", [])[:limit]
            for item in items:
                data_list = item.get("data") or []
                links = item.get("links") or []
                title = data_list[0].get("title") if data_list else clean_q
                preview_url = links[0].get("href") if links else None
                locked = encrypt_link(preview_url) if preview_url else None
                if locked:
                    save_to_neuron_vault("video", f"NASA: {title}", ["nasa", "space", clean_q], locked_url=locked)
                results.append({"source": "nasa", "title": title, "locked_preview": locked})
            push_live_event("NASA_API", "NeuronVault", "OK", f"{len(results)}টি NASA আইটেম এসেছে")
        except Exception as exc:
            push_live_event("NASA_API", "Fallback", "FALLBACK", f"NASA ত্রুটি: {str(exc)[:80]}", is_fallback=True)

        MEDIA_VAULT_CACHE[cache_key] = results
        return results

    def search_pixabay_videos(self, query: str, per_page: int = 3) -> list:
        if not PIXABAY_API_KEY:
            return []
        clean_q = (query or "technology").strip()
        cache_key = f"pixabay:{clean_q.lower()}:{per_page}"
        if cache_key in MEDIA_VAULT_CACHE:
            return MEDIA_VAULT_CACHE[cache_key]

        results = []
        try:
            push_live_event("MasterBrain", "Pixabay_API", "SYNCING", f"Pixabay ভিডিও সার্চ: {clean_q}")
            resp = requests.get(
                "https://pixabay.com/api/videos/",
                params={"key": PIXABAY_API_KEY, "q": clean_q, "per_page": per_page},
                timeout=12,
            )
            resp.raise_for_status()
            for hit in resp.json().get("hits", []):
                videos = hit.get("videos", {})
                chosen = videos.get("medium") or videos.get("small") or {}
                url = chosen.get("url")
                if url:
                    locked = encrypt_link(url)
                    LATEST_STOCK_LOCKED_URLS.append(locked)
                    save_to_neuron_vault(
                        kind="video",
                        title=f"Pixabay: {clean_q}",
                        tags=["pixabay", "stock", clean_q],
                        locked_url=locked,
                    )
                    results.append({"source": "pixabay", "id": hit.get("id"), "locked_url": locked})
            push_live_event("Pixabay_API", "NeuronVault", "OK", f"{len(results)}টি Pixabay ভিডিও ভল্টে জমা হয়েছে")
        except Exception as exc:
            push_live_event("Pixabay_API", "Fallback", "FALLBACK", f"Pixabay ত্রুটি: {str(exc)[:80]}", is_fallback=True)

        MEDIA_VAULT_CACHE[cache_key] = results
        return results

    def search_pexels_videos(self, query: str, per_page: int = 3) -> list:
        if not PEXELS_API_KEY:
            return []
        clean_q = (query or "futuristic technology").strip()
        cache_key = f"pexels:{clean_q.lower()}:{per_page}"
        if cache_key in MEDIA_VAULT_CACHE:
            return MEDIA_VAULT_CACHE[cache_key]

        results = []
        try:
            push_live_event("MasterBrain", "Pexels_API", "SYNCING", f"Pexels ভিডিও সার্চ: {clean_q}")
            resp = requests.get(
                "https://api.pexels.com/videos/search",
                headers={"Authorization": PEXELS_API_KEY},
                params={"query": clean_q, "per_page": per_page},
                timeout=12,
            )
            resp.raise_for_status()
            for vid in resp.json().get("videos", []):
                files = vid.get("video_files") or []
                mp4s = [f for f in files if (f.get("file_type") or "").endswith("mp4") and f.get("link")]
                mp4s.sort(key=lambda x: x.get("width") or 9999)
                if mp4s:
                    locked = encrypt_link(mp4s[0]["link"])
                    LATEST_STOCK_LOCKED_URLS.append(locked)
                    save_to_neuron_vault(
                        kind="video",
                        title=f"Pexels: {clean_q}",
                        tags=["pexels", "stock", clean_q],
                        locked_url=locked,
                    )
                    results.append({"source": "pexels", "id": vid.get("id"), "locked_url": locked})
            push_live_event("Pexels_API", "NeuronVault", "OK", f"{len(results)}টি Pexels ভিডিও ভল্টে জমা হয়েছে")
        except Exception as exc:
            push_live_event("Pexels_API", "Fallback", "FALLBACK", f"Pexels ত্রুটি: {str(exc)[:80]}", is_fallback=True)

        MEDIA_VAULT_CACHE[cache_key] = results
        return results

    def generate_plan_with_retry(
        self,
        niche: str,
        topic: str,
        language: str,
        format_type: str,
        clip_seconds: int,
        visual_style: str,
    ) -> dict:
        if not client:
            raise RuntimeError("GEMINI_API_KEY সেট করা নেই।")

        sec = normalize_clip_seconds(clip_seconds)
        lang_clean = normalize_language(language)
        prompt = f"""
Create a JSON video plan for:
- Niche: {niche}
- Topic: {topic}
- Language: {lang_clean}
- Format: {format_type}
- Allowed clip duration per scene: strictly {sec} seconds (only 5 or 10 seconds allowed)
- Visual Style: {visual_style}

Return ONLY valid JSON:
{{
  "title": "title in {lang_clean}",
  "hook": "hook in {lang_clean}",
  "voiceover_script": "concise voiceover in {lang_clean}",
  "neuron_tags": ["tag1", "tag2", "tag3"],
  "search_keywords": ["english stock keyword 1", "english stock keyword 2"],
  "scenes": [
    {{
      "scene_number": 1,
      "clip_seconds": {sec},
      "duration": "{sec}s",
      "visual_prompt": "visual description in English",
      "narration": "narration in {lang_clean}",
      "on_screen_text": "short text in {lang_clean}",
      "sfx": "click"
    }},
    {{
      "scene_number": 2,
      "clip_seconds": {sec},
      "duration": "{sec}s",
      "visual_prompt": "visual description in English",
      "narration": "narration in {lang_clean}",
      "on_screen_text": "short text in {lang_clean}",
      "sfx": "whoosh"
    }}
  ]
}}
"""
        models_to_try = [GEMINI_PRIMARY_MODEL]
        if GEMINI_FALLBACK_MODEL and GEMINI_FALLBACK_MODEL != GEMINI_PRIMARY_MODEL:
            models_to_try.append(GEMINI_FALLBACK_MODEL)

        last_err = None
        for m_idx, model_name in enumerate(models_to_try):
            for attempt in range(3):
                try:
                    push_live_event("MasterBrain", f"Gemini({model_name})", "SYNCING", f"চেষ্টা {attempt + 1}/3")
                    resp = client.models.generate_content(
                        model=model_name,
                        contents=prompt,
                        config=types.GenerateContentConfig(response_mime_type="application/json"),
                    )
                    raw = (resp.text or "").strip()
                    if raw.startswith("```"):
                        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE).strip()
                    plan = json.loads(raw)
                    for i, sc in enumerate(plan.get("scenes") or []):
                        sc["scene_number"] = i + 1
                        sc["clip_seconds"] = normalize_clip_seconds(sc.get("clip_seconds", sec))
                        sc["duration"] = f"{sc['clip_seconds']}s"
                    save_to_neuron_vault(
                        kind="plan",
                        title=plan.get("title") or topic,
                        tags=[niche, topic, visual_style] + (plan.get("neuron_tags") or []),
                        meta={"plan": plan},
                    )
                    return plan
                except Exception as exc:
                    last_err = exc
                    msg = str(exc)
                    is_busy = "503" in msg or "UNAVAILABLE" in msg or "high demand" in msg.lower() or "429" in msg
                    push_live_event(
                        f"Gemini({model_name})",
                        "RetryGate",
                        "FALLBACK",
                        f"চাপ ({attempt + 1}/3): {msg[:80]}",
                        is_fallback=True,
                    )
                    if is_busy and attempt < 2:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    break
            if m_idx < len(models_to_try) - 1:
                push_live_event(
                    "MasterBrain",
                    "FallbackModel",
                    "FALLBACK",
                    f"{models_to_try[m_idx + 1]}-এ সুইচ হচ্ছে",
                    is_fallback=True,
                )

        raise RuntimeError(f"সার্ভারে এই মুহূর্তে চাপ বেশি আছে; একটু পর আবার চেষ্টা করুন। ({str(last_err)[:90]})")

    def monitor_snapshot(self) -> dict:
        with STATE_LOCK:
            tel = dict(LIVE_MONITOR)
            tel["recent_events"] = list(LIVE_MONITOR["recent_events"])
            vault_count = len(NEURON_VAULT_RECORDS)
        return {
            "server_time": _now_iso(),
            "secrets_exposed": False,
            "allowed_durations": list(ALLOWED_DURATIONS),
            "firebase_enabled": bool(FIREBASE_DB_URL),
            "telemetry": tel,
            "vault_stats": {"neuron_items": vault_count, "cached_queries": len(MEDIA_VAULT_CACHE)},
        }


neural_brain = MasterBrainNeuralEngine()
_load_vault_from_firebase()


def _clean_tts_text(text: str) -> str:
    return " ".join((text or "").split()).strip()


def _refine_audio_with_ffmpeg(raw_path: str, final_path: str) -> bool:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return False
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        raw_path,
        "-af",
        "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar",
        "44100",
        "-ac",
        "1",
        "-b:a",
        "128k",
        final_path,
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        return proc.returncode == 0 and os.path.exists(final_path) and os.path.getsize(final_path) > 0
    except Exception:
        return False


async def _save_tts_audio(text: str, voice: str, out_path: str, rate: str = "-4%", pitch: str = "+1Hz") -> None:
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    await communicate.save(out_path)


def generate_free_tts(text: str, language: str = "Bengali Female") -> dict:
    if not EDGE_TTS_AVAILABLE:
        return {"ok": False, "error": "edge-tts ইনস্টল করা নেই।"}
    cleaned = _clean_tts_text(text)
    if not cleaned:
        return {"ok": False, "error": "ভয়েসের জন্য টেক্সট দেওয়া হয়নি।"}

    lang_clean = normalize_language(language)
    voice = VOICE_MAP.get(lang_clean, "bn-BD-NabanitaNeural")
    ts = int(time.time())
    raw_path = os.path.join(OUTPUT_DIR, f"tts_raw_{ts}.mp3")
    final_path = os.path.join(OUTPUT_DIR, f"tts_clean_{ts}.mp3")
    set_live_stage("TTS_SYNTHESIS", "ভয়েস তৈরি ও পরিশোধন চলছে...", f"Edge-TTS ({voice})", count_request=True)
    try:
        asyncio.run(_save_tts_audio(cleaned, voice, raw_path))
        if not os.path.exists(raw_path) or os.path.getsize(raw_path) == 0:
            return {"ok": False, "error": "অডিও তৈরি হয়নি।"}
        chosen_path = raw_path
        refined = False
        if _refine_audio_with_ffmpeg(raw_path, final_path):
            try:
                os.remove(raw_path)
            except Exception:
                pass
            chosen_path = final_path
            refined = True
        rec = save_to_neuron_vault(
            kind="audio",
            title=f"TTS ({lang_clean})",
            tags=["tts", "voice", lang_clean],
            local_path=chosen_path,
        )
        return {
            "ok": True,
            "voice": voice,
            "refined": refined,
            "file": rec["file_url"],
            "local_path": chosen_path,
            "neuron_token": rec["neuron_token"],
        }
    except Exception as exc:
        if os.path.exists(raw_path):
            try:
                os.remove(raw_path)
            except Exception:
                pass
        return {"ok": False, "error": f"TTS সমস্যা: {str(exc)}"}
    finally:
        set_live_stage("IDLE", "প্রস্তুত (IDLE)", None, count_request=False)


def _resolve_video_size(format_type: str | None) -> tuple[int, int]:
    fmt = (format_type or "").lower()
    if "short" in fmt or "9:16" in fmt or "reel" in fmt:
        return (360, 640)
    return (640, 360)


def _slice_video(clip, start_t: float, end_t: float):
    if MOVIEPY_V2 and hasattr(clip, "subclipped"):
        return clip.subclipped(start_t, end_t)
    return clip.subclip(start_t, end_t)


def _resize_video(clip, size: tuple[int, int]):
    if MOVIEPY_V2 and hasattr(clip, "resized"):
        return clip.resized(new_size=size)
    return clip.resize(newsize=size)


def _trim_and_resize_clip(src_video_path: str, target_seconds: int, size: tuple[int, int], part_index: int = 0):
    sec = normalize_clip_seconds(target_seconds)
    clip = VideoFileClip(src_video_path)
    try:
        dur = float(clip.duration or 0)
        if dur <= 0:
            raise ValueError("ক্লিপের দৈর্ঘ্য পাওয়া যায়নি")
        start_t = 0.0
        if dur > float(sec):
            max_start = max(0.0, dur - float(sec))
            start_t = min(max_start, float((part_index * 2) % max(1, int(max_start) + 1)))
        end_t = min(dur, start_t + float(sec))
        sliced = _slice_video(clip, start_t, end_t)
        return _resize_video(sliced, size)
    except Exception:
        clip.close()
        raise


def _make_dynamic_fallback_clip(sec: int, size: tuple[int, int], idx: int):
    # স্টক ভিডিও না পেলেও ভিন্ন রঙের দৃশ্য ও নির্দিষ্ট সেকেন্ডের ক্লিপ তৈরি করে
    palette = [(18, 28, 52), (30, 22, 58), (15, 42, 48), (44, 24, 38)]
    bg_color = palette[idx % len(palette)]
    base = ColorClip(size=size, color=bg_color, duration=float(sec))
    push_live_event("MoviePy", "VisualFallback", "FALLBACK", f"পার্ট {idx + 1} ({sec}s) ভিজ্যুয়াল ফলব্যাক তৈরি", is_fallback=True)
    return base


def _mix_clip_audio(video_clip, sfx_name: str | None = None, voice_path: str | None = None, offset_sec: float = 0.0):
    audio_tracks = []
    if video_clip.audio:
        audio_tracks.append(video_clip.audio)

    clip_dur = float(video_clip.duration or 5.0)
    if sfx_name and sfx_name != "none":
        for ext in (".mp3", ".wav"):
            p = os.path.join(SFX_DIR, f"{sfx_name}{ext}")
            if os.path.exists(p):
                try:
                    sfx_a = AudioFileClip(p)
                    s_dur = min(float(sfx_a.duration or 0.45), clip_dur)
                    if MOVIEPY_V2 and hasattr(sfx_a, "subclipped"):
                        sfx_a = sfx_a.subclipped(0, s_dur)
                    elif hasattr(sfx_a, "subclip"):
                        sfx_a = sfx_a.subclip(0, s_dur)
                    if hasattr(sfx_a, "with_volume_scaled"):
                        sfx_a = sfx_a.with_volume_scaled(0.28)
                    elif hasattr(sfx_a, "volumex"):
                        sfx_a = sfx_a.volumex(0.28)
                    audio_tracks.append(sfx_a)
                    push_live_event("AudioMixer", "SFX_Track", "OK", f"সাউন্ড ইফেক্ট ({sfx_name}) যুক্ত হয়েছে")
                except Exception:
                    pass
                break

    if voice_path and os.path.exists(voice_path) and os.path.getsize(voice_path) > 0:
        try:
            v_clip = AudioFileClip(voice_path)
            v_total = float(v_clip.duration or 0)
            if v_total > offset_sec:
                v_end = min(v_total, offset_sec + clip_dur)
                if MOVIEPY_V2 and hasattr(v_clip, "subclipped"):
                    v_part = v_clip.subclipped(offset_sec, v_end)
                else:
                    v_part = v_clip.subclip(offset_sec, v_end)
                audio_tracks.append(v_part)
                push_live_event("AudioMixer", "VoiceSync", "OK", f"ভয়েস সিঙ্ক ({offset_sec:.1f}s–{v_end:.1f}s)")
        except Exception:
            pass

    if not audio_tracks:
        return video_clip

    try:
        comp = CompositeAudioClip(audio_tracks) if len(audio_tracks) > 1 else audio_tracks[0]
        return video_clip.with_audio(comp) if hasattr(video_clip, "with_audio") else video_clip.set_audio(comp)
    except Exception:
        return video_clip


def _load_source_for_neuron_item(record: dict, dest_tmp: str) -> str | None:
    lp = record.get("local_path")
    if lp and os.path.exists(lp) and os.path.getsize(lp) > 1024:
        push_live_event("NeuronVault", "LocalFile", "OK", f"ভল্ট ফাইল ব্যবহার: {record.get('neuron_token')}")
        return lp

    locked = record.get("locked_url")
    if isinstance(locked, dict) and locked.get("encrypted"):
        url = decrypt_link(locked["encrypted"], mode=locked.get("mode") or "fernet-sha256")
        if url and url.startswith(("http://", "https://")):
            try:
                push_live_event("StockVault", "Downloader", "SYNCING", f"ক্লিপ ডাউনলোড হচ্ছে ({record.get('neuron_token')})")
                with requests.get(url, stream=True, timeout=15) as r:
                    r.raise_for_status()
                    ct = (r.headers.get("content-type") or "").lower()
                    if "text/html" in ct or "image/" in ct:
                        return None
                    with open(dest_tmp, "wb") as f:
                        written = 0
                        for ch in r.iter_content(chunk_size=65536):
                            if ch:
                                written += len(ch)
                                if written > 25 * 1024 * 1024:
                                    break
                                f.write(ch)
                if os.path.exists(dest_tmp) and os.path.getsize(dest_tmp) > 1024:
                    push_live_event("Downloader", "MoviePy", "OK", f"ডাউনলোড সম্পন্ন ({record.get('neuron_token')})")
                    return dest_tmp
            except Exception as exc:
                push_live_event("Downloader", "Fallback", "FALLBACK", f"ডাউনলোড ত্রুটি: {str(exc)[:70]}", is_fallback=True)
    return None


@app.route("/api/health", methods=["GET"])
def api_health():
    with STATE_LOCK:
        st = dict(LIVE_MONITOR)
    return jsonify({
        "ok": True,
        "gemini_configured": bool(GEMINI_API_KEY),
        "edge_tts_available": EDGE_TTS_AVAILABLE,
        "moviepy_available": MOVIEPY_AVAILABLE,
        "allowed_durations": list(ALLOWED_DURATIONS),
        "supported_languages": list(VOICE_MAP.keys()),
        "current_stage": st["current_stage"],
        "stage_label_bn": st["stage_label_bn"],
    })


@app.route("/api/brain-monitor", methods=["GET"])
def api_brain_monitor():
    return jsonify(neural_brain.monitor_snapshot())


@app.route("/api/generate-plan", methods=["POST"])
def api_generate_plan():
    ok, err = check_firewall(require_master=False)
    if not ok:
        return jsonify({"ok": False, "error": err}), 429

    body = request.get_json(silent=True) or {}
    niche = (body.get("niche") or "Tech & AI").strip()
    topic = (body.get("topic") or "").strip()
    language = normalize_language(body.get("language"))
    format_type = (body.get("format_type") or "Short Video (9:16)").strip()
    visual_style = (body.get("visual_style") or "Cinematic Dark AI").strip()
    sec = normalize_clip_seconds(body.get("clip_seconds") or body.get("duration") or 5)

    if not topic:
        return jsonify({"ok": False, "error": "অনুগ্রহ করে একটি Topic লিখুন।"}), 400

    set_live_stage("PLAN_GENERATION", "স্ক্রিপ্ট ও মিডিয়া ডাউনলোড সিঙ্ক হচ্ছে...", topic[:40], count_request=True)
    try:
        plan = neural_brain.generate_plan_with_retry(niche, topic, language, format_type, sec, visual_style)
        keywords = plan.get("search_keywords") or [topic]
        primary_q = keywords[0] if keywords else topic
        cat = neural_brain.route_category(niche, topic)

        matched_local = match_neuron_clips([niche, topic, visual_style] + (plan.get("neuron_tags") or []), limit=2)
        pix_res = neural_brain.search_pixabay_videos(primary_q, per_page=2)
        pex_res = neural_brain.search_pexels_videos(primary_q, per_page=2)
        nasa_res = neural_brain.search_nasa_library(primary_q, limit=2) if cat == "science_space" else []

        return jsonify({
            "ok": True,
            "clip_seconds": sec,
            "language": language,
            "plan": plan,
            "neuron_matches": [m["neuron_token"] for m in matched_local],
            "media_sources": {
                "category": cat,
                "pixabay_count": len(pix_res),
                "pexels_count": len(pex_res),
                "nasa_count": len(nasa_res),
                "vault_matches": len(matched_local),
            },
        })
    except Exception as exc:
        push_live_event("MasterBrain", "Client", "ERROR", str(exc))
        return jsonify({"ok": False, "error": str(exc)}), 503
    finally:
        set_live_stage("IDLE", "প্রস্তুত (IDLE)", None, count_request=False)


@app.route("/api/tts", methods=["POST"])
def api_tts():
    ok, err = check_firewall(require_master=False)
    if not ok:
        return jsonify({"ok": False, "error": err}), 429
    body = request.get_json(silent=True) or {}
    res = generate_free_tts(body.get("text", ""), language=normalize_language(body.get("language")))
    return jsonify(res), (200 if res.get("ok") else 400)


@app.route("/api/build-clips", methods=["POST"])
@app.route("/api/build-steps", methods=["POST"])
def api_build_clips():
    ok, err = check_firewall(require_master=False)
    if not ok:
        return jsonify({"ok": False, "error": err}), 429
    if not MOVIEPY_AVAILABLE:
        return jsonify({"ok": False, "error": "MoviePy ইনস্টল করা নেই।"}), 400

    body = request.get_json(silent=True) or {}
    raw_durations = body.get("durations") or [body.get("clip_seconds", 5)]
    durations = [normalize_clip_seconds(d) for d in raw_durations][:4]
    skipped = set(int(x) for x in (body.get("skipped_scenes") or []) if str(x).isdigit())
    tags = body.get("tags") or []
    topic_hint = (body.get("topic") or "").strip()
    language = normalize_language(body.get("language"))
    script_text = (body.get("script_text") or topic_hint).strip()
    size = _resolve_video_size(body.get("format_type"))
    sfx_list = body.get("sfx_list") or []
    default_sfx = body.get("sfx") or "click"

    active_durations = [d for idx, d in enumerate(durations) if idx not in skipped]
    if not active_durations:
        return jsonify({"ok": False, "error": "সব ক্লিপ স্কিপ করা হয়েছে; অন্তত একটি ক্লিপ রাখুন।"}), 400

    set_live_stage("VIDEO_RENDER", f"রিয়েল {active_durations}s ক্লিপ ও ভয়েস সিঙ্ক হচ্ছে...", "MoviePy Editor", count_request=True)
    ts = int(time.time())
    out_name = f"chitti_{'_'.join(map(str, active_durations))}s_{ts}.mp4"
    out_path = os.path.join(OUTPUT_DIR, out_name)

    voice_local_path = None
    if script_text and EDGE_TTS_AVAILABLE:
        tts_out = generate_free_tts(script_text, language=language)
        if tts_out.get("ok") and tts_out.get("local_path"):
            voice_local_path = tts_out["local_path"]

    built_clips = []
    temp_files = []
    final_video = None
    try:
        neuron_candidates = match_neuron_clips(tags, limit=len(active_durations) + 3)
        if not neuron_candidates:
            q = topic_hint or " ".join([str(t) for t in tags if t]).strip() or "technology"
            neural_brain.search_pixabay_videos(q, per_page=3)
            neural_brain.search_pexels_videos(q, per_page=3)
            with STATE_LOCK:
                neuron_candidates = [r for r in NEURON_VAULT_RECORDS if r.get("kind") in ("video", "upload")][:5]

        elapsed_offset = 0.0
        for idx, sec in enumerate(active_durations):
            set_live_stage("VIDEO_RENDER", f"পার্ট {idx + 1}/{len(active_durations)} ({sec}s) কাটা ও জোড়া হচ্ছে...", f"Part {idx + 1}")
            tmp_dl = os.path.join(OUTPUT_DIR, f"dl_{ts}_{idx}.mp4")
            temp_files.append(tmp_dl)
            src_file = None

            if idx < len(neuron_candidates):
                src_file = _load_source_for_neuron_item(neuron_candidates[idx], tmp_dl)
            if not src_file:
                for cand in neuron_candidates[:4]:
                    src_file = _load_source_for_neuron_item(cand, tmp_dl)
                    if src_file:
                        break

            if src_file:
                c = _trim_and_resize_clip(src_file, sec, size, part_index=idx)
            else:
                c = _make_dynamic_fallback_clip(sec, size, idx)

            chosen_sfx = sfx_list[idx] if idx < len(sfx_list) and sfx_list[idx] else default_sfx
            c = _mix_clip_audio(c, sfx_name=chosen_sfx, voice_path=voice_local_path, offset_sec=elapsed_offset)
            elapsed_offset += float(sec)
            built_clips.append(c)

        final_video = built_clips[0] if len(built_clips) == 1 else concatenate_videoclips(built_clips, method="compose")
        final_video.write_videofile(out_path, fps=24, codec="libx264", audio_codec="aac", logger=None)

        saved_rec = save_to_neuron_vault(
            kind="video",
            title=f"Video ({'_'.join(map(str, active_durations))}s)",
            tags=["rendered", "synced_video"] + [str(t) for t in tags],
            local_path=out_path,
        )
        return jsonify({
            "ok": True,
            "durations": active_durations,
            "file": saved_rec["file_url"],
            "merged_file": saved_rec["file_url"],
            "neuron_token": saved_rec["neuron_token"],
        })
    except Exception as exc:
        push_live_event("MoviePy", "Client", "ERROR", str(exc))
        return jsonify({"ok": False, "error": f"ভিডিও রেন্ডার করতে সমস্যা হয়েছে: {str(exc)}"}), 500
    finally:
        for c in built_clips:
            try:
                c.close()
            except Exception:
                pass
        if final_video is not None:
            try:
                final_video.close()
            except Exception:
                pass
        for tf in temp_files:
            if os.path.exists(tf):
                try:
                    os.remove(tf)
                except Exception:
                    pass
        set_live_stage("IDLE", "প্রস্তুত (IDLE)", None, count_request=False)


@app.route("/api/vault/upload", methods=["POST"])
def api_vault_upload():
    ok, err = check_firewall(require_master=False)
    if not ok:
        return jsonify({"ok": False, "error": err}), 429

    if "file" not in request.files:
        return jsonify({"ok": False, "error": "আপলোড করার জন্য কোনো ফাইল নির্বাচন করা হয়নি।"}), 400

    f = request.files["file"]
    if not f or not f.filename:
        return jsonify({"ok": False, "error": "ফাইলের নাম পাওয়া যায়নি।"}), 400

    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in ALLOWED_UPLOAD_EXTS:
        return jsonify({"ok": False, "error": f"এই ফাইল ফরম্যাট ({ext}) অনুমোদিত নয়।"}), 400

    raw_tags = (request.form.get("tags") or "custom_upload,copyright_free").split(",")
    title = (request.form.get("title") or os.path.splitext(f.filename)[0]).strip()
    safe_name = f"up_{int(time.time())}_{hashlib.md5(f.filename.encode('utf-8')).hexdigest()[:8]}{ext}"
    dest = os.path.join(VAULT_DIR, safe_name)
    f.save(dest)

    kind = "audio" if ext in (".mp3", ".wav") else "video"
    rec = save_to_neuron_vault(kind=kind, title=title, tags=raw_tags, local_path=dest, meta={"uploaded": True})
    return jsonify({"ok": True, "item": rec})


@app.route("/api/vault/items", methods=["GET"])
def api_vault_items():
    with STATE_LOCK:
        items = [
            {
                "id": r["id"],
                "neuron_token": r["neuron_token"],
                "kind": r["kind"],
                "title": r["title"],
                "tags": r["tags"],
                "file_url": r.get("file_url"),
                "created_at": r.get("created_at"),
            }
            for r in NEURON_VAULT_RECORDS
        ]
    return jsonify({"ok": True, "items": items})


@app.route("/api/vault/delete/<item_id>", methods=["DELETE", "POST"])
def api_vault_delete(item_id):
    with STATE_LOCK:
        target = next((r for r in NEURON_VAULT_RECORDS if r["id"] == item_id), None)
        if not target:
            return jsonify({"ok": False, "error": "আইটেমটি পাওয়া যায়নি।"}), 404
        NEURON_VAULT_RECORDS[:] = [r for r in NEURON_VAULT_RECORDS if r["id"] != item_id]

    _delete_vault_from_firebase(item_id)
    lp = target.get("local_path")
    if lp and os.path.exists(lp) and (lp.startswith(VAULT_DIR) or lp.startswith(OUTPUT_DIR)):
        try:
            os.remove(lp)
        except Exception:
            pass
    push_live_event("NeuronVault", "Delete", "OK", f"মুছে ফেলা হয়েছে: {target.get('title')}")
    return jsonify({"ok": True, "deleted_id": item_id})


@app.route("/api/vault/encrypt", methods=["POST"])
def api_vault_encrypt():
    ok, err = check_firewall(require_master=True)
    if not ok:
        return jsonify({"ok": False, "error": err}), 403
    body = request.get_json(silent=True) or {}
    return jsonify(encrypt_payload(body.get("payload", {}), custom_key=body.get("custom_key")))


@app.route("/api/vault/decrypt", methods=["POST"])
def api_vault_decrypt():
    ok, err = check_firewall(require_master=True)
    if not ok:
        return jsonify({"ok": False, "error": err}), 403
    body = request.get_json(silent=True) or {}
    try:
        data = decrypt_payload(
            body.get("data", ""),
            cipher=body.get("cipher", "fernet-sha256"),
            custom_key=body.get("custom_key"),
        )
        return jsonify({"ok": True, "payload": data})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400


@app.route(f"/{OUTPUT_DIR}/<path:filename>", methods=["GET"])
def serve_output_file(filename):
    return send_from_directory(OUTPUT_DIR, filename, as_attachment=False)


@app.route(f"/{VAULT_DIR}/<path:filename>", methods=["GET"])
def serve_vault_file(filename):
    return send_from_directory(VAULT_DIR, filename, as_attachment=False)


@app.route("/", methods=["GET"])
def serve_index():
    return send_from_directory(".", "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
