import { getDeps, isConfigured } from '@/lib/firebaseAdmin';
import { requirePermission } from '@/lib/serverAuth';
import { ROLES, PLANS } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

// Admin only. Lists the newest 200 users.
export async function GET(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  const deps = getDeps();
  const auth = await requirePermission(request, deps, 'users:manage');
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  const snap = await deps.db.collection('users').orderBy('createdAt', 'desc').limit(200).get();
  const users = snap.docs.map((d) => {
    const u = d.data();
    return { uid: d.id, email: u.email, name: u.name, role: u.role, plan: u.plan, disabled: Boolean(u.disabled) };
  });
  return Response.json({ users });
}

// Admin only. Changes role, plan or disabled state of one user.
export async function POST(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  const deps = getDeps();
  const auth = await requirePermission(request, deps, 'users:manage');
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }
  const { uid, role, plan, disabled } = body || {};
  if (typeof uid !== 'string' || !uid) return Response.json({ error: 'bad_request' }, { status: 400 });

  const update = {};
  if (role !== undefined) {
    if (!ROLES.includes(role)) return Response.json({ error: 'bad_request' }, { status: 400 });
    update.role = role;
  }
  if (plan !== undefined) {
    if (!PLANS.includes(plan)) return Response.json({ error: 'bad_request' }, { status: 400 });
    update.plan = plan;
  }
  if (disabled !== undefined) {
    if (typeof disabled !== 'boolean') return Response.json({ error: 'bad_request' }, { status: 400 });
    update.disabled = disabled;
  }
  if (!Object.keys(update).length) return Response.json({ error: 'bad_request' }, { status: 400 });

  // An admin cannot lock themselves out by mistake.
  if (uid === auth.user.uid && (update.role && update.role !== 'admin' || update.disabled === true)) {
    return Response.json({ error: 'cannot_change_self' }, { status: 400 });
  }

  const ref = deps.db.collection('users').doc(uid);
  const snap = await ref.get();
  if (!snap.exists) return Response.json({ error: 'not_found' }, { status: 404 });
  await ref.update(update);
  return Response.json({ ok: true });
}
