import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, dailyLimit, DEFAULT_DAILY_LIMITS } from '../lib/permissions.js';
import { askGemini, GeminiError } from '../lib/gemini.js';
import { authenticate, ensureProfile, requirePermission } from '../lib/serverAuth.js';
import { consume, refund, usageId } from '../lib/usage.js';

/* ---------- helpers ---------- */
const req = (token) => ({ headers: new Headers(token ? { authorization: `Bearer ${token}` } : {}) });

function fakeDeps(tokens = {}, profiles = {}) {
  return {
    verifyIdToken: async (t) => {
      if (!tokens[t]) throw new Error('bad token');
      return tokens[t];
    },
    getProfile: async (uid) => profiles[uid] ?? null,
    createProfile: async (uid, data) => { profiles[uid] = data; },
    profiles,
  };
}

function fakeDb() {
  const store = new Map();
  const ref = (c, id) => ({ path: `${c}/${id}` });
  return {
    store,
    collection: (c) => ({ doc: (id) => ref(c, id) }),
    runTransaction: async (fn) =>
      fn({
        get: async (r) => ({ exists: store.has(r.path), data: () => store.get(r.path) }),
        set: (r, d) => store.set(r.path, d),
      }),
  };
}

const geminiResponse = (body, status = 200) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});
const geminiCode = async (p) => { try { await p; } catch (e) { return e instanceof GeminiError ? e.code : `other:${e.message}`; } return 'no-error'; };

/* ---------- permissions ---------- */
test('admin can do everything, editor only blog and downloads, user nothing', () => {
  assert.ok(can({ role: 'admin' }, 'users:manage'));
  assert.ok(can({ role: 'editor' }, 'blog:manage'));
  assert.ok(!can({ role: 'editor' }, 'users:manage'));
  assert.ok(!can({ role: 'user' }, 'blog:manage'));
  assert.ok(!can(null, 'blog:manage'));
});

test('daily limits come from the plan, and an admin override wins', () => {
  assert.equal(dailyLimit('free'), DEFAULT_DAILY_LIMITS.free);
  assert.equal(dailyLimit('vip'), DEFAULT_DAILY_LIMITS.vip);
  assert.equal(dailyLimit('free', { free: 3 }), 3);
  assert.equal(dailyLimit('free', { free: 0 }), 0);
  assert.equal(dailyLimit('free', { free: 'lots' }), DEFAULT_DAILY_LIMITS.free);
  assert.equal(dailyLimit('mystery'), DEFAULT_DAILY_LIMITS.free);
});

/* ---------- gemini ---------- */
test('gemini: returns the text and sends the key in a header, not the URL', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Hello ' }, { text: 'world' }] } }] }) };
  };
  const text = await askGemini({ prompt: 'hi', system: 's', apiKey: 'KEY123', model: 'm1', fetchImpl });
  assert.equal(text, 'Hello world');
  assert.ok(seen.url.includes('/models/m1:generateContent'));
  assert.ok(!seen.url.includes('KEY123'));
  assert.equal(seen.init.headers['x-goog-api-key'], 'KEY123');
  const body = JSON.parse(seen.init.body);
  assert.equal(body.contents[0].parts[0].text, 'hi');
  assert.equal(body.systemInstruction.parts[0].text, 's');
});

test('gemini: errors are mapped to clear codes', async () => {
  const base = { prompt: 'hi', apiKey: 'k', model: 'm' };
  assert.equal(await geminiCode(askGemini({ ...base, apiKey: '' })), 'not_configured');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: geminiResponse({}, 429) })), 'rate_limited');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: geminiResponse({}, 403) })), 'rejected');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: geminiResponse({}, 500) })), 'upstream');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: geminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }) })), 'blocked');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: geminiResponse({ candidates: [] }) })), 'empty');
  assert.equal(await geminiCode(askGemini({ ...base, fetchImpl: async () => { throw new Error('offline'); } })), 'network');
});

/* ---------- serverAuth ---------- */
test('authenticate: needs a valid token and an active profile', async () => {
  const deps = fakeDeps(
    { good: { uid: 'u1' }, off: { uid: 'u2' }, ghost: { uid: 'u3' } },
    { u1: { email: 'a@x.com', name: 'A', role: 'user', plan: 'free' }, u2: { email: 'b@x.com', name: 'B', role: 'user', plan: 'free', disabled: true } }
  );
  assert.equal((await authenticate(req('good'), deps)).uid, 'u1');
  assert.equal(await authenticate(req(), deps), null);
  assert.equal(await authenticate(req('forged'), deps), null);
  assert.equal(await authenticate(req('off'), deps), null);
  assert.equal(await authenticate(req('ghost'), deps), null);
  assert.equal(await authenticate({ headers: new Headers({ authorization: 'Basic abc' }) }, deps), null);
});

test('ensureProfile: first visit makes a free user, never an admin', async () => {
  const deps = fakeDeps({ t1: { uid: 'u1', email: 'new@x.com' } });
  const p = await ensureProfile(req('t1'), deps, 'Nadia');
  assert.equal(p.role, 'user');
  assert.equal(p.plan, 'free');
  assert.equal(p.name, 'Nadia');
  assert.equal(deps.profiles.u1.role, 'user');
});

test('ensureProfile: an existing admin is not downgraded or reset', async () => {
  const deps = fakeDeps({ t1: { uid: 'u1', email: 'boss@x.com' } }, { u1: { email: 'boss@x.com', name: 'Boss', role: 'admin', plan: 'enterprise' } });
  const p = await ensureProfile(req('t1'), deps, 'Someone else');
  assert.equal(p.role, 'admin');
  assert.equal(p.name, 'Boss');
});

test('ensureProfile: a disabled user gets nothing', async () => {
  const deps = fakeDeps({ t1: { uid: 'u1' } }, { u1: { email: 'a@x.com', role: 'user', plan: 'free', disabled: true } });
  assert.equal(await ensureProfile(req('t1'), deps), null);
});

test('requirePermission: 401 when signed out, 403 for a normal user, ok for admin', async () => {
  const deps = fakeDeps(
    { u: { uid: 'u1' }, a: { uid: 'u2' } },
    { u1: { email: 'u@x.com', role: 'user', plan: 'free' }, u2: { email: 'a@x.com', role: 'admin', plan: 'free' } }
  );
  assert.equal((await requirePermission(req(), deps, 'users:manage')).status, 401);
  assert.equal((await requirePermission(req('u'), deps, 'users:manage')).status, 403);
  assert.equal((await requirePermission(req('a'), deps, 'users:manage')).user.uid, 'u2');
});

/* ---------- usage ---------- */
test('usage: allows up to the limit, then refuses', async () => {
  const db = fakeDb();
  const t = Date.UTC(2026, 11, 14, 10);
  assert.deepEqual(await consume(db, 'u1', 2, t), { ok: true, used: 1, limit: 2 });
  assert.deepEqual(await consume(db, 'u1', 2, t), { ok: true, used: 2, limit: 2 });
  assert.equal((await consume(db, 'u1', 2, t)).ok, false);
});

test('usage: the count starts again on a new day and is separate per user', async () => {
  const db = fakeDb();
  const d1 = Date.UTC(2026, 11, 14, 10);
  const d2 = Date.UTC(2026, 11, 15, 10);
  await consume(db, 'u1', 1, d1);
  assert.equal((await consume(db, 'u1', 1, d1)).ok, false);
  assert.equal((await consume(db, 'u1', 1, d2)).ok, true);
  assert.equal((await consume(db, 'u2', 1, d1)).ok, true);
  assert.notEqual(usageId('u1', d1), usageId('u1', d2));
});

test('usage: a refund gives the use back and never goes below zero', async () => {
  const db = fakeDb();
  const t = Date.UTC(2026, 11, 14, 10);
  await consume(db, 'u1', 1, t);
  await refund(db, 'u1', t);
  assert.equal((await consume(db, 'u1', 1, t)).ok, true);
  await refund(db, 'u1', t);
  await refund(db, 'u1', t);
  assert.equal(db.store.get(`usage/${usageId('u1', t)}`).count, 0);
});

test('usage: a limit of zero blocks everything', async () => {
  assert.equal((await consume(fakeDb(), 'u1', 0)).ok, false);
});

/* ---------- ads ---------- */
import { validateAd, isHttpsUrl, AD_SLOT_IDS } from '../lib/ads.js';
import { claimAdmin, keysMatch } from '../lib/bootstrap.js';
import { toPath } from '../lib/paths.js';

test('ads: AdSense needs a real publisher id and unit id', () => {
  assert.equal(validateAd('footer', { type: 'adsense', adsenseClient: 'ca-pub-1234567890123456', adsenseSlot: '1234567890' }).ok, true);
  assert.equal(validateAd('footer', { type: 'adsense', adsenseClient: 'pub-123', adsenseSlot: '1234567890' }).ok, false);
  assert.equal(validateAd('footer', { type: 'adsense', adsenseClient: 'ca-pub-1234567890123456', adsenseSlot: '12x' }).ok, false);
  assert.equal(validateAd('footer', { type: 'adsense', adsenseClient: '"><script>', adsenseSlot: '1234567890' }).ok, false);
});

test('ads: sponsor banners must use https links and have a description', () => {
  const good = { type: 'sponsor', imageUrl: 'https://cdn.example.com/b.png', linkUrl: 'https://shop.example.com', alt: 'Shop' };
  assert.equal(validateAd('home-hero', good).ok, true);
  assert.equal(validateAd('home-hero', { ...good, linkUrl: 'http://shop.example.com' }).ok, false);
  assert.equal(validateAd('home-hero', { ...good, imageUrl: 'javascript:alert(1)' }).ok, false);
  assert.equal(validateAd('home-hero', { ...good, imageUrl: 'data:image/png;base64,AAAA' }).ok, false);
  assert.equal(validateAd('home-hero', { ...good, alt: '' }).ok, false);
});

test('ads: unknown placements and types are refused, "none" is allowed', () => {
  assert.equal(validateAd('login-page', { type: 'none' }).ok, false);
  assert.equal(validateAd('footer', { type: 'popup' }).ok, false);
  assert.equal(validateAd('footer', {}).ok, false);
  assert.equal(validateAd('footer', { type: 'none' }).ok, true);
  assert.equal(AD_SLOT_IDS.length, 7);
  assert.equal(isHttpsUrl('https://a.example'), true);
  assert.equal(isHttpsUrl('not a url'), false);
});

test('ads: nothing extra is saved besides the validated fields', () => {
  const r = validateAd('footer', { type: 'sponsor', imageUrl: 'https://a.example/i.png', linkUrl: 'https://a.example', alt: 'A', evil: '<script>' });
  assert.deepEqual(Object.keys(r.value).sort(), ['alt', 'imageUrl', 'linkUrl', 'type']);
});

/* ---------- first admin ---------- */
test('first admin: the right key works once, then it is closed', async () => {
  const KEY = 'a-long-random-setup-key-123';
  let admin = false;
  const base = { user: { uid: 'u1' }, setupKey: KEY, adminExists: async () => admin, promote: async () => { admin = true; } };
  assert.equal((await claimAdmin({ ...base, key: 'wrong' })).error, 'wrong_key');
  assert.equal(admin, false);
  assert.equal((await claimAdmin({ ...base, key: KEY })).ok, true);
  assert.equal(admin, true);
  assert.equal((await claimAdmin({ ...base, key: KEY })).error, 'admin_exists');
});

test('first admin: off when the key is missing or too short, and needs sign-in', async () => {
  const base = { user: { uid: 'u1' }, adminExists: async () => false, promote: async () => {} };
  assert.equal((await claimAdmin({ ...base, key: 'x', setupKey: '' })).error, 'not_configured');
  assert.equal((await claimAdmin({ ...base, key: 'short', setupKey: 'short' })).error, 'not_configured');
  assert.equal((await claimAdmin({ ...base, user: null, key: 'k', setupKey: 'a-long-random-setup-key-123' })).error, 'sign_in_required');
  assert.equal(keysMatch('abc', 'abc'), true);
  assert.equal(keysMatch('abc', 'abd'), false);
});

test('paths: design hash links become real page paths', () => {
  assert.equal(toPath('#business-os'), '/business-os');
  assert.equal(toPath('#tool-assistant'), '/tool/assistant');
  assert.equal(toPath('#bos-pos'), '/business-os/pos');
  assert.equal(toPath('#home'), '/');
});
