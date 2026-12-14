import { ADS } from './data.js';

export const AD_SLOT_IDS = ADS.map((a) => a.id);
export const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,20}$/;
export const ADSENSE_SLOT_RE = /^\d{5,20}$/;

export function isHttpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// Checks one ad placement. Used on the server before saving, on the server before
// serving, and in the browser before drawing. Returns { ok, value } or { ok:false, error }.
export function validateAd(slot, input) {
  if (!AD_SLOT_IDS.includes(slot)) return { ok: false, error: 'unknown_slot' };
  const type = input?.type;
  if (type === 'none') return { ok: true, value: { type: 'none' } };
  if (type === 'adsense') {
    const client = String(input.adsenseClient ?? '').trim();
    const unit = String(input.adsenseSlot ?? '').trim();
    if (!ADSENSE_CLIENT_RE.test(client) || !ADSENSE_SLOT_RE.test(unit)) return { ok: false, error: 'invalid' };
    return { ok: true, value: { type: 'adsense', adsenseClient: client, adsenseSlot: unit } };
  }
  if (type === 'sponsor') {
    const imageUrl = String(input.imageUrl ?? '').trim();
    const linkUrl = String(input.linkUrl ?? '').trim();
    const alt = String(input.alt ?? '').trim().slice(0, 120);
    if (!isHttpsUrl(imageUrl) || !isHttpsUrl(linkUrl) || !alt) return { ok: false, error: 'invalid' };
    return { ok: true, value: { type: 'sponsor', imageUrl, linkUrl, alt } };
  }
  return { ok: false, error: 'invalid' };
}
