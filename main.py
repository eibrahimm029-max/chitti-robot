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
    from moviepy import AudioFileClip, ColorClip, CompositeAudioClip, VideoFileClip, concatenate_videoclips
    MOVIEPY_AVAILABLE = True
    MOVIEPY_V2 = True
except Exception:
    try:
        from moviepy.editor import AudioFileClip, ColorClip, CompositeAudioClip, VideoFileClip, concatenate_videoclips
        MOVIEPY_AVAILABLE = True
        MOVIEPY_V2 = False
    except Exception:
        MOVIEPY_AVAILABLE = False

app = Flask(__name__, static_folder=".", static_url_path="")
CORS(app)

OUTPUT_DIR = "outputs"
SFX_DIR = "assets/sfx"
os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(SFX_DIR, exist_ok=True)

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
YOUTUBE_API_KEY = os.environ.get("YOUTUBE_API_KEY")
PIXVERSE_API_KEY = os.environ.get("PIXVERSE_API_KEY")
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY")
PEXELS_API_KEY = os.environ.get("PEXELS_API_KEY")
MASTER_KEY = os.environ.get("MASTER_KEY") or os.environ.get("LINK_SECRET_KEY")

GEMINI_PRIMARY_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")
GEMINI_FALLBACK_MODEL = os.environ.get("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")
client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

ALLOWED_DURATIONS = (5, 10)

VOICE_MAP = {
    "Bengali": "bn-BD-NabanitaNeural",
    "Bengali Female": "bn-BD-NabanitaNeural",
    "Bengali Male": "bn-BD-PradeepNeural",
    "English": "en-US-AriaNeural",
    "Hindi": "hi-IN-SwaraNeural",
}

MEDIA_VAULT_CACHE = {}
CUSTOM_ASSET_VAULT = {
    "islamic_nasheed": [],
    "science_space": [],
    "tech_cinematic": [],
}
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


def push_live_event(source: str, target: str, status: str, detail: str, is_fallback: bool = False):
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
            "from": source,
            "to": target,
            "status": status,
            "detail": detail,
        })
        LIVE_MONITOR["recent_events"] = LIVE_MONITOR["recent_events"][:25]


def set_live_stage(stage_code: str, stage_label_bn: str, task_name: str | None = None, count_request: bool = False):
    with STATE_LOCK:
        LIVE_MONITOR["current_stage"] = stage_code
        LIVE_MONITOR["stage_label_bn"] = stage_label_bn
        LIVE_MONITOR["sync_state"] = "IDLE" if stage_code == "IDLE" else "PROCESSING"
        LIVE_MONITOR["active_task"] = task_name
        LIVE_MONITOR["last_sync_at"] = _now_iso()
        if count_request:
            LIVE_MONITOR["total_requests"] += 1


def check_firewall(require_master: bool = False, limit_per_min: int = 35) -> tuple[bool, str | None]:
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
        push_live_event("FirewallVault", "FernetCipher", "OK", f"ডেটা এনক্রিপ্ট হয়েছে ({digest})")
        return {"ok": True, "cipher": "fernet-sha256", "id": digest, "data": token}

    encoded = base64.urlsafe_b64encode(raw_bytes).decode("utf-8")
    push_live_event("FirewallVault", "Base64Fallback", "FALLBACK", f"MASTER_KEY ছাড়া এনকোড ({digest})", is_fallback=True)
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


class MasterBrainNeuralEngine:
    """কেন্দ্রীয় নিয়ন্ত্রক: Gemini Retry/Fallback, মিডিয়া সার্চ, ভল্ট এনক্রিপশন ও টেলিমেট্রি পরিচালনা করে।"""

    def route_category(self, niche: str, topic: str) -> str:
        text = f"{niche} {topic}".lower()
        if any(w in text for w in ["islam", "ইসলাম", "nasheed", "নাসিহ", "quran", "কোরআন"]):
            return "islamic_nasheed"
        if any(w in text for w in ["nasa", "space", "planet", "rocket", "satellite", "গ্রহ", "রকেট", "মহাকাশ"]):
            return "science_space"
        return "tech_cinematic"

    def search_nasa_library(self, query: str, media_type: str = "video", limit: int = 3) -> list:
        clean_q = (query or "saturn rocket launch").strip()
        cache_key = f"nasa:{media_type}:{clean_q.lower()}:{limit}"
        if cache_key in MEDIA_VAULT_CACHE:
            push_live_event("MasterBrain", "VaultCache(NASA)", "OK", f"ক্যাশ থেকে পাওয়া গেছে: {clean_q}")
            return MEDIA_VAULT_CACHE[cache_key]

        results = []
        try:
            push_live_event("MasterBrain", "NASA_API", "SYNCING", f"সার্চ হচ্ছে: {clean_q}")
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
                nasa_id = data_list[0].get("nasa_id") if data_list else None
                preview_url = links[0].get("href") if links else None
                results.append({
                    "source": "nasa",
                    "nasa_id": nasa_id,
                    "title": title,
                    "locked_preview": encrypt_link(preview_url) if preview_url else None,
                })
            push_live_event("NASA_API", "MasterBrain", "OK", f"{len(results)}টি NASA আইটেম এসেছে")
        except Exception as exc:
            push_live_event("NASA_API", "VaultFallback", "FALLBACK", f"NASA ত্রুটি: {str(exc)}", is_fallback=True)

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
            push_live_event("MasterBrain", "Pixabay_API", "SYNCING", f"ভিডিও খোঁজা হচ্ছে: {clean_q}")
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
                    results.append({"source": "pixabay", "id": hit.get("id"), "locked_url": locked})
            push_live_event("Pixabay_API", "MasterBrain", "OK", f"{len(results)}টি Pixabay ভিডিও এসেছে")
        except Exception as exc:
            push_live_event("Pixabay_API", "VaultFallback", "FALLBACK", f"Pixabay ত্রুটি: {str(exc)}", is_fallback=True)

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
            push_live_event("MasterBrain", "Pexels_API", "SYNCING", f"Pexels ভিডিও খোঁজা হচ্ছে: {clean_q}")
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
                    results.append({"source": "pexels", "id": vid.get("id"), "locked_url": locked})
            push_live_event("Pexels_API", "MasterBrain", "OK", f"{len(results)}টি Pexels ভিডিও এসেছে")
        except Exception as exc:
            push_live_event("Pexels_API", "VaultFallback", "FALLBACK", f"Pexels ত্রুটি: {str(exc)}", is_fallback=True)

        MEDIA_VAULT_CACHE[cache_key] = results
        return results

    def generate_plan_with_retry(self, niche: str, topic: str, language: str, format_type: str, clip_seconds: int, visual_style: str) -> dict:
        if not client:
            raise RuntimeError("GEMINI_API_KEY সেট করা নেই।")

        sec = normalize_clip_seconds(clip_seconds)
        prompt = f"""
You are a short-form AI video director. Create a structured JSON plan for:
- Niche: {niche}
- Topic: {topic}
- Language: {language}
- Format: {format_type}
- Allowed Clip Duration per Scene: strictly {sec} seconds (only 5 or 10 seconds allowed)
- Visual Style: {visual_style}

Return ONLY valid JSON with these exact keys:
{{
  "title": "catchy title in {language}",
  "hook": "strong 1-line hook in {language}",
  "voiceover_script": "concise voiceover narration in {language}",
  "thumbnail_prompt": "cinematic visual prompt in English",
  "search_keywords": ["english stock keyword 1", "english stock keyword 2"],
  "scenes": [
    {{
      "scene_number": 1,
      "duration": "{sec}s",
      "clip_seconds": {sec},
      "visual_prompt": "detailed visual description in English",
      "narration": "narration line in {language}",
      "on_screen_text": "short overlay text in {language}",
      "sfx": "click"
    }},
    {{
      "scene_number": 2,
      "duration": "{sec}s",
      "clip_seconds": {sec},
      "visual_prompt": "detailed visual description in English",
      "narration": "narration line in {language}",
      "on_screen_text": "short overlay text in {language}",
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
                    raw_text = (resp.text or "").strip()
                    if raw_text.startswith("```"):
                        raw_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text, flags=re.IGNORECASE).strip()
                    plan = json.loads(raw_text)
                    for idx, sc in enumerate(plan.get("scenes") or []):
                        sc["scene_number"] = idx + 1
                        sc["clip_seconds"] = normalize_clip_seconds(sc.get("clip_seconds", sec))
                        sc["duration"] = f"{sc['clip_seconds']}s"
                    push_live_event(f"Gemini({model_name})", "MasterBrain", "OK", "স্ক্রিপ্ট ও সিন প্ল্যান সম্পন্ন")
                    return plan
                except Exception as exc:
                    last_err = exc
                    err_str = str(exc)
                    is_busy = "503" in err_str or "UNAVAILABLE" in err_str or "high demand" in err_str.lower() or "429" in err_str
                    push_live_event(
                        f"Gemini({model_name})",
                        "RetryGate",
                        "FALLBACK",
                        f"সাময়িক চাপ ({attempt + 1}/3): {err_str[:90]}",
                        is_fallback=True,
                    )
                    if is_busy and attempt < 2:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    break
            if m_idx < len(models_to_try) - 1:
                push_live_event("MasterBrain", "FallbackModel", "FALLBACK", f"{models_to_try[m_idx + 1]}-এ সুইচ হচ্ছে", is_fallback=True)

        raise RuntimeError(f"সার্ভারে এই মুহূর্তে অতিরিক্ত চাপ চলছে; কয়েক সেকেন্ড পর আবার চেষ্টা করুন। ({str(last_err)[:100]})")

    def monitor_snapshot(self) -> dict:
        with STATE_LOCK:
            telemetry_copy = dict(LIVE_MONITOR)
            telemetry_copy["recent_events"] = list(LIVE_MONITOR["recent_events"])

        modules = [
            {
                "id": "gemini",
                "name": "Master Brain (Gemini)",
                "online": bool(GEMINI_API_KEY),
                "model": f"{GEMINI_PRIMARY_MODEL} -> {GEMINI_FALLBACK_MODEL}",
                "connects_to": ["Pixabay_API", "Pexels_API", "NASA_API"],
                "capability": "স্ক্রিপ্ট, সিন প্ল্যান ও ৫s/১০s অটো ডিরেকশন",
                "fallback": "503/429 এলে রিট্রাই ও ফলব্যাক মডেল",
            },
            {
                "id": "stock_vault",
                "name": "Pixabay, Pexels & NASA Vault",
                "online": bool(PIXABAY_API_KEY or PEXELS_API_KEY or True),
                "connects_to": ["MasterBrain", "VaultLock"],
                "capability": "কীওয়ার্ড অনুযায়ী কপিরাইট-ফ্রি ভিডিও খোঁজা",
                "fallback": "একটি সোর্স না পেলে অন্য সোর্স ও ক্যাশ ভল্ট",
            },
            {
                "id": "master_lock",
                "name": "Master Vault & Firewall",
                "online": bool(MASTER_KEY),
                "connects_to": ["VaultCache", "ExternalConnectors"],
                "capability": "Fernet-SHA256 এনক্রিপশন ও রিকোয়েস্ট সুরক্ষা",
                "fallback": "সঠিক Master Key ছাড়া ব্লক",
            },
            {
                "id": "tts",
                "name": "Edge-TTS & Voice Refiner",
                "online": EDGE_TTS_AVAILABLE,
                "connects_to": ["FFmpegRefiner", "OutputsFolder"],
                "capability": "বাংলা ছেলে/মেয়ে ভয়েস তৈরি ও পরিশোধন",
                "fallback": "ffmpeg না থাকলে নিরাপদ অডিও আউটপুট",
            },
            {
                "id": "moviepy",
                "name": "MoviePy (5s/10s + Skip + SFX)",
                "online": MOVIEPY_AVAILABLE,
                "connects_to": ["StockVault", "OutputsFolder"],
                "capability": "শুধু ৫s ও ১০s ক্লিপ, স্কিপ সাপোর্ট ও বাটন সাউন্ড ইফেক্ট",
                "fallback": "ColorClip ফলব্যাক ও অস্থায়ী ফাইল পরিষ্কার",
            },
        ]

        return {
            "server_time": _now_iso(),
            "secrets_exposed": False,
            "allowed_durations": list(ALLOWED_DURATIONS),
            "telemetry": telemetry_copy,
            "vault_stats": {
                "cached_queries": len(MEDIA_VAULT_CACHE),
                "categories": {k: len(v) for k, v in CUSTOM_ASSET_VAULT.items()},
            },
            "modules": modules,
        }


neural_brain = MasterBrainNeuralEngine()


def _clean_tts_text(text: str) -> str:
    return " ".join((text or "").split()).strip()


def _refine_audio_with_ffmpeg(raw_path: str, final_path: str) -> bool:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return False
    cmd = [
        ffmpeg_bin, "-y", "-i", raw_path,
        "-af", "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-ar", "44100", "-ac", "1", "-b:a", "128k", final_path,
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        return proc.returncode == 0 and os.path.exists(final_path) and os.path.getsize(final_path) > 0
    except Exception:
        return False


async def _save_tts_audio(text: str, voice: str, out_path: str, rate: str = "-4%", pitch: str = "+1Hz") -> None:
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    await communicate.save(out_path)


def generate_free_tts(text: str, language: str = "Bengali Female", rate: str = "-4%", pitch: str = "+1Hz") -> dict:
    if not EDGE_TTS_AVAILABLE:
        return {"ok": False, "error": "edge-tts ইনস্টল করা নেই।"}
    cleaned = _clean_tts_text(text)
    if not cleaned:
        return {"ok": False, "error": "ভয়েসের জন্য কোনো টেক্সট দেওয়া হয়নি।"}

    voice = VOICE_MAP.get(language, "bn-BD-NabanitaNeural")
    ts = int(time.time())
    raw_path = os.path.join(OUTPUT_DIR, f"tts_raw_{ts}.mp3")
    final_path = os.path.join(OUTPUT_DIR, f"tts_clean_{ts}.mp3")
    set_live_stage("TTS_SYNTHESIS", "ভয়েস তৈরি ও পরিশোধন চলছে...", f"Edge-TTS ({voice})", count_request=True)
    try:
        asyncio.run(_save_tts_audio(cleaned, voice, raw_path, rate=rate, pitch=pitch))
        if not os.path.exists(raw_path) or os.path.getsize(raw_path) == 0:
            return {"ok": False, "error": "অডিও তৈরি হয়নি; ভাষা ও টেক্সট যাচাই করুন।"}
        if _refine_audio_with_ffmpeg(raw_path, final_path):
            if os.path.exists(raw_path):
                os.remove(raw_path)
            push_live_event("AudioRefiner", "OutputsFolder", "OK", f"পরিশোধিত অডিও: {os.path.basename(final_path)}")
            return {"ok": True, "voice": voice, "refined": True, "file": f"/{OUTPUT_DIR}/{os.path.basename(final_path)}"}
        fb_name = f"tts_{ts}.mp3"
        os.replace(raw_path, os.path.join(OUTPUT_DIR, fb_name))
        return {"ok": True, "voice": voice, "refined": False, "file": f"/{OUTPUT_DIR}/{fb_name}"}
    except Exception as exc:
        if os.path.exists(raw_path):
            try:
                os.remove(raw_path)
            except Exception:
                pass
        return {"ok": False, "error": f"TTS তৈরি করতে সমস্যা হয়েছে: {str(exc)}"}
    finally:
        set_live_stage("IDLE", "প্রস্তুত (IDLE)", None, count_request=False)


def _resolve_video_size(format_type: str | None) -> tuple[int, int]:
    fmt = (format_type or "").lower()
    if "short" in fmt or "9:16" in fmt or "reel" in fmt:
        return (360, 640)
    return (640, 360)


def _collect_candidate_locked_urls(category: str | None = None) -> list[dict]:
    candidates = [x for x in reversed(LATEST_STOCK_LOCKED_URLS) if isinstance(x, dict) and x.get("encrypted")]
    pool = CUSTOM_ASSET_VAULT.get(category, []) if category else [i for v in CUSTOM_ASSET_VAULT.values() for i in v]
    for item in reversed(pool):
        if isinstance(item, dict) and item.get("encrypted"):
            candidates.append(item)
    for cache_val in reversed(list(MEDIA_VAULT_CACHE.values())):
        if isinstance(cache_val, list):
            for entry in cache_val:
                if isinstance(entry, dict):
                    locked = entry.get("locked_url") or entry.get("locked_preview")
                    if isinstance(locked, dict) and locked.get("encrypted"):
                        candidates.append(locked)
    seen, unique = set(), []
    for c in candidates:
        cid = c.get("id") or c.get("encrypted")[:20]
        if cid not in seen:
            seen.add(cid)
            unique.append(c)
    return unique


def _download_stock_clip(locked_obj: dict, dest_path: str) -> bool:
    url = decrypt_link(locked_obj.get("encrypted", ""), mode=locked_obj.get("mode") or "fernet-sha256")
    if not url or not url.startswith(("http://", "https://")):
        return False
    try:
        push_live_event("StockVault", "Downloader", "SYNCING", f"ক্লিপ ডাউনলোড হচ্ছে ({locked_obj.get('id', 'link')})")
        with requests.get(url, stream=True, timeout=15) as r:
            r.raise_for_status()
            ct = (r.headers.get("content-type") or "").lower()
            if "text/html" in ct or "image/" in ct:
                return False
            written = 0
            with open(dest_path, "wb") as f:
                for chunk in r.iter_content(chunk_size=65536):
                    if chunk:
                        written += len(chunk)
                        if written > 25 * 1024 * 1024:
                            break
                        f.write(chunk)
        ok = os.path.exists(dest_path) and os.path.getsize(dest_path) > 1024
        if ok:
            push_live_event("Downloader", "MoviePy", "OK", "স্টক ক্লিপ ডাউনলোড সম্পন্ন")
        return ok
    except Exception:
        if os.path.exists(dest_path):
            try:
                os.remove(dest_path)
            except Exception:
                pass
        return False


def _slice_video(clip, end_t: float):
    if MOVIEPY_V2 and hasattr(clip, "subclipped"):
        return clip.subclipped(0, end_t)
    return clip.subclip(0, end_t)


def _resize_video(clip, size: tuple[int, int]):
    if MOVIEPY_V2 and hasattr(clip, "resized"):
        return clip.resized(new_size=size)
    return clip.resize(newsize=size)


def _trim_and_resize_clip(src_video_path: str, target_seconds: int, size: tuple[int, int]):
    sec = normalize_clip_seconds(target_seconds)
    clip = VideoFileClip(src_video_path)
    try:
        dur = float(clip.duration or 0)
        if dur <= 0:
            raise ValueError("ভিডিওর দৈর্ঘ্য পাওয়া যায়নি")
        end_t = min(float(sec), dur)
        sub = _slice_video(clip, end_t)
        return _resize_video(sub, size)
    except Exception:
        clip.close()
        raise


def _attach_optional_sfx(video_clip, sfx_name: str | None = None):
    if not sfx_name or sfx_name == "none":
        return video_clip
    sfx_path = os.path.join(SFX_DIR, f"{sfx_name}.mp3")
    if not os.path.exists(sfx_path):
        sfx_path = os.path.join(SFX_DIR, f"{sfx_name}.wav")
    if not os.path.exists(sfx_path):
        return video_clip
    try:
        sfx_audio = AudioFileClip(sfx_path)
        sfx_dur = min(float(sfx_audio.duration or 0.4), float(video_clip.duration or 5.0))
        if MOVIEPY_V2 and hasattr(sfx_audio, "subclipped"):
            sfx_audio = sfx_audio.subclipped(0, sfx_dur)
        elif hasattr(sfx_audio, "subclip"):
            sfx_audio = sfx_audio.subclip(0, sfx_dur)
        if hasattr(sfx_audio, "with_volume_scaled"):
            sfx_audio = sfx_audio.with_volume_scaled(0.22)
        elif hasattr(sfx_audio, "volumex"):
            sfx_audio = sfx_audio.volumex(0.22)
        if video_clip.audio:
            comp = CompositeAudioClip([video_clip.audio, sfx_audio])
            return video_clip.with_audio(comp) if hasattr(video_clip, "with_audio") else video_clip.set_audio(comp)
        return video_clip.with_audio(sfx_audio) if hasattr(video_clip, "with_audio") else video_clip.set_audio(sfx_audio)
    except Exception:
        return video_clip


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
    language = (body.get("language") or "Bengali Female").strip()
    format_type = (body.get("format_type") or "Short Video (9:16)").strip()
    visual_style = (body.get("visual_style") or "Cinematic Dark AI").strip()
    sec = normalize_clip_seconds(body.get("clip_seconds") or body.get("duration") or 5)

    if not topic:
        return jsonify({"ok": False, "error": "অনুগ্রহ করে একটি Topic লিখুন।"}), 400

    set_live_stage("PLAN_GENERATION", "Gemini স্ক্রিপ্ট ও মিডিয়া সংযোগ চলছে...", topic[:40], count_request=True)
    try:
        plan = neural_brain.generate_plan_with_retry(niche, topic, language, format_type, sec, visual_style)
        keywords = plan.get("search_keywords") or [topic]
        primary_q = keywords[0] if keywords else topic
        cat = neural_brain.route_category(niche, topic)

        pix_res = neural_brain.search_pixabay_videos(primary_q, per_page=2)
        pex_res = neural_brain.search_pexels_videos(primary_q, per_page=2)
        nasa_res = neural_brain.search_nasa_library(primary_q, limit=2) if cat == "science_space" else []

        return jsonify({
            "ok": True,
            "clip_seconds": sec,
            "plan": plan,
            "media_sources": {
                "category": cat,
                "pixabay_count": len(pix_res),
                "pexels_count": len(pex_res),
                "nasa_count": len(nasa_res),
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
    res = generate_free_tts(body.get("text", ""), language=body.get("language", "Bengali Female"))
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
    size = _resolve_video_size(body.get("format_type"))
    sfx_name = body.get("sfx") or "click"

    active_durations = [d for idx, d in enumerate(durations) if idx not in skipped]
    if not active_durations:
        return jsonify({"ok": False, "error": "সবগুলো ক্লিপ স্কিপ করা হয়েছে; অন্তত একটি ক্লিপ চালু রাখুন।"}), 400

    set_live_stage("VIDEO_RENDER", f"{active_durations}s ক্লিপ রেন্ডার হচ্ছে...", "MoviePy Sequencer", count_request=True)
    ts = int(time.time())
    out_name = f"clip_{'_'.join(map(str, active_durations))}s_{ts}.mp4"
    out_path = os.path.join(OUTPUT_DIR, out_name)

    built_clips = []
    temp_files = []
    final_video = None
    try:
        candidates = _collect_candidate_locked_urls()
        for idx, sec in enumerate(active_durations):
            tmp_dl = os.path.join(OUTPUT_DIR, f"dl_{ts}_{idx}.mp4")
            temp_files.append(tmp_dl)
            downloaded = False
            if idx < len(candidates):
                downloaded = _download_stock_clip(candidates[idx], tmp_dl)
            if not downloaded:
                for cand in candidates[:3]:
                    if _download_stock_clip(cand, tmp_dl):
                        downloaded = True
                        break

            if downloaded:
                c = _trim_and_resize_clip(tmp_dl, sec, size)
            else:
                push_live_event("MoviePy", "ColorClipFallback", "FALLBACK", f"{sec}s ডিফল্ট ক্লিপ তৈরি হয়েছে", is_fallback=True)
                c = ColorClip(size=size, color=(15, 23, 42), duration=float(sec))

            c = _attach_optional_sfx(c, sfx_name=sfx_name)
            built_clips.append(c)

        final_video = built_clips[0] if len(built_clips) == 1 else concatenate_videoclips(built_clips, method="compose")
        final_video.write_videofile(out_path, fps=24, codec="libx264", audio_codec="aac", logger=None)
        return jsonify({
            "ok": True,
            "durations": active_durations,
            "file": f"/{OUTPUT_DIR}/{out_name}",
            "merged_file": f"/{OUTPUT_DIR}/{out_name}",
        })
    except Exception as exc:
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


@app.route("/", methods=["GET"])
def serve_index():
    return send_from_directory(".", "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
