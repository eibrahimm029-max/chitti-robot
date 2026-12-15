import { getDeps, isConfigured } from '@/lib/firebaseAdmin';
import { authenticate } from '@/lib/serverAuth';
import { askGemini, GeminiError } from '@/lib/gemini';
import { dailyLimit } from '@/lib/permissions';
import { consume, refund } from '@/lib/usage';

export const dynamic = 'force-dynamic';

const SYSTEM =
  'You are the NEXORA AI assistant. Answer clearly and briefly. ' +
  'Reply in the same language the user writes in (Bangla or English).';

export async function POST(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  if (!process.env.GEMINI_API_KEY) return Response.json({ error: 'not_configured' }, { status: 503 });

  let prompt;
  try {
    prompt = (await request.json())?.prompt;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }

  const deps = getDeps();
  const user = await authenticate(request, deps);
  if (!user) return Response.json({ error: 'sign_in_required' }, { status: 401 });

  // Admin can override limits with a Firestore document config/limits.
  let overrides = null;
  try {
    const snap = await deps.db.collection('config').doc('limits').get();
    if (snap.exists) overrides = snap.data();
  } catch {
    // fall back to defaults
  }
  const limit = dailyLimit(user.plan, overrides);

  const slot = await consume(deps.db, user.uid, limit);
  if (!slot.ok) return Response.json({ error: 'limit_reached', limit }, { status: 429 });

  try {
    const text = await askGemini({
      prompt: prompt.trim(),
      system: SYSTEM,
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL,
    });
    return Response.json({ text, remaining: Math.max(0, limit - slot.used) });
  } catch (err) {
    await refund(deps.db, user.uid).catch(() => {});
    const code = err instanceof GeminiError ? err.code : 'upstream';
    const status = code === 'rate_limited' ? 429 : code === 'blocked' ? 422 : 502;
    return Response.json({ error: code }, { status });
  }
}
