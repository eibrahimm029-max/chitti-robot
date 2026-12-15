import { can } from './permissions.js';

// `deps` is { verifyIdToken(token), getProfile(uid), createProfile(uid, data) }.
// routes get it from lib/firebaseAdmin.js; tests pass fakes.

function bearer(request) {
  const header = request.headers.get('authorization') || '';
  const m = header.match(/^Bearer (.+)$/);
  return m ? m[1] : null;
}

// Returns the signed-in user with role and plan, or null.
// A disabled account counts as signed out.
export async function authenticate(request, deps) {
  const token = bearer(request);
  if (!token) return null;
  let decoded;
  try {
    decoded = await deps.verifyIdToken(token);
  } catch {
    return null;
  }
  const profile = await deps.getProfile(decoded.uid);
  if (!profile || profile.disabled) return null;
  return {
    uid: decoded.uid,
    email: profile.email,
    name: profile.name,
    role: profile.role,
    plan: profile.plan,
  };
}

// Called right after sign-in. Creates the profile on first visit.
// New users are always role "user" and plan "free".
export async function ensureProfile(request, deps, nameHint) {
  const token = bearer(request);
  if (!token) return null;
  let decoded;
  try {
    decoded = await deps.verifyIdToken(token);
  } catch {
    return null;
  }
  let profile = await deps.getProfile(decoded.uid);
  if (!profile) {
    profile = {
      email: decoded.email || '',
      name: String(nameHint || decoded.name || (decoded.email || '').split('@')[0] || 'User').trim().slice(0, 100),
      role: 'user',
      plan: 'free',
      disabled: false,
      createdAt: Date.now(),
    };
    await deps.createProfile(decoded.uid, profile);
  }
  if (profile.disabled) return null;
  return { uid: decoded.uid, ...profile };
}

// Returns { user } when allowed, or { status, error } to send back.
export async function requirePermission(request, deps, permission) {
  const user = await authenticate(request, deps);
  if (!user) return { status: 401, error: 'sign_in_required' };
  if (!can(user, permission)) return { status: 403, error: 'forbidden' };
  return { user };
}
