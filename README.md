# নাগরিক সহায়ক ব্যাকএন্ড (Render)

## Render সেটিংস
- Build Command: `pip install -r requirements.txt`
- Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Environment Variables:
  - `ADMIN_SECRET` = আপনার মাস্টার কি
  - `GEMINI_API_KEY` = আপনার Gemini key
  - `ALLOWED_ORIGINS` = আপনার সাইটের লিংক (যেমন `https://mysite.netlify.app`)
  - ঐচ্ছিক: `FIREBASE_URL`, `FIREBASE_SECRET`, `GEMINI_MODEL`

## Endpoints
| Method | Path | কে পারবে |
|---|---|---|
| GET | /api/health | সবাই (সার্ভার জাগানোর পিং) |
| GET | /api/items | সবাই (প্রকাশিত আইটেম) |
| POST | /api/chat | সবাই (AI চ্যাট) |
| POST | /api/admin/check | অ্যাডমিন (হেডার `X-Admin-Key`) |
| POST | /api/draft | অ্যাডমিন |
| POST | /api/publish | অ্যাডমিন |
| POST | /api/unpublish | অ্যাডমিন |

## জরুরি কথা
- Render ফ্রি প্ল্যানের ডিস্ক স্থায়ী নয়। রিস্টার্ট বা নতুন ডিপ্লয়ে `items.json` মুছে যায়। প্রকাশিত আইটেম স্থায়ী রাখতে `FIREBASE_URL` ব্যবহার করুন (Realtime Database, নিয়ম এমন রাখুন যাতে সরাসরি ক্লায়েন্ট থেকে লেখা বন্ধ থাকে)।
- `ALLOWED_ORIGINS` অবশ্যই আপনার আসল সাইটের লিংকে সীমিত করুন।
- মাস্টার কি ও Gemini key কখনো পেজের কোডে বা GitHub-এ রাখবেন না।
- একই কি ৫ বার ভুল দিলে সার্ভার ১ মিনিট অনুরোধ আটকে দেয়।
