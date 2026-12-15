import { createHash, timingSafeEqual } from 'node:crypto';

// Creates the first admin without a computer. The site owner sets ADMIN_SETUP_KEY
// on the server, signs up on the site, then enters the key once.
// It refuses as soon as any admin exists, so it cannot be used later.

export function keysMatch(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export async function claimAdmin({ user, key, setupKey, adminExists, promote }) {
  if (!setupKey || String(setupKey).length < 16) return { status: 503, error: 'not_configured' };
  if (!user) return { status: 401, error: 'sign_in_required' };
  if (await adminExists()) return { status: 409, error: 'admin_exists' };
  if (typeof key !== 'string' || !keysMatch(key, setupKey)) return { status: 403, error: 'wrong_key' };
  await promote(user.uid);
  return { ok: true };
}
