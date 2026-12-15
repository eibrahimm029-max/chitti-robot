import { getDeps, isConfigured } from '@/lib/firebaseAdmin';
import { authenticate } from '@/lib/serverAuth';
import { claimAdmin } from '@/lib/bootstrap';

export const dynamic = 'force-dynamic';

// A signed-in user enters the one-time setup key to become the first admin.
export async function POST(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  let key = '';
  try {
    key = (await request.json())?.key;
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const deps = getDeps();
  const user = await authenticate(request, deps);
  const result = await claimAdmin({
    user,
    key,
    setupKey: process.env.ADMIN_SETUP_KEY,
    adminExists: async () => !(await deps.db.collection('users').where('role', '==', 'admin').limit(1).get()).empty,
    promote: (uid) => deps.db.collection('users').doc(uid).update({ role: 'admin' }),
  });
  if (result.error) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ ok: true });
}
