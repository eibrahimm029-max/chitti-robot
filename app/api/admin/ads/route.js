import { getDeps, isConfigured } from '@/lib/firebaseAdmin';
import { requirePermission } from '@/lib/serverAuth';
import { validateAd } from '@/lib/ads';

export const dynamic = 'force-dynamic';

// Admin only. Everything saved, including switched-off placements.
export async function GET(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  const deps = getDeps();
  const auth = await requirePermission(request, deps, 'ads:manage');
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });
  const ads = {};
  const snap = await deps.db.collection('ads').get();
  snap.forEach((d) => { ads[d.id] = d.data(); });
  return Response.json({ ads });
}

// Admin only. Saves one placement. Type "none" removes it.
export async function POST(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  const deps = getDeps();
  const auth = await requirePermission(request, deps, 'ads:manage');
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const result = validateAd(body?.slot, body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  const ref = deps.db.collection('ads').doc(body.slot);
  if (result.value.type === 'none') await ref.delete();
  else await ref.set({ ...result.value, updatedAt: Date.now() });
  return Response.json({ ok: true });
}
