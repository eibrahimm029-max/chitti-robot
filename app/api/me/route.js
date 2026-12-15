import { getDeps, isConfigured } from '@/lib/firebaseAdmin';
import { ensureProfile } from '@/lib/serverAuth';

export const dynamic = 'force-dynamic';

// Called by the browser right after sign-in. Creates the profile on first visit
// and returns the role and plan. The role can never be chosen by the client.
export async function POST(request) {
  if (!isConfigured()) return Response.json({ error: 'not_configured' }, { status: 503 });
  let nameHint = '';
  try {
    const body = await request.json();
    if (typeof body?.name === 'string') nameHint = body.name;
  } catch {
    // no body is fine
  }
  const profile = await ensureProfile(request, getDeps(), nameHint);
  if (!profile) return Response.json({ error: 'sign_in_required' }, { status: 401 });
  const { uid, email, name, role, plan } = profile;
  return Response.json({ uid, email, name, role, plan });
}
