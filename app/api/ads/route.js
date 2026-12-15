import { getDb, isConfigured } from '@/lib/firebaseAdmin';
import { validateAd } from '@/lib/ads';

export const dynamic = 'force-dynamic';

// Public. Returns only the ad placements an admin has switched on and that pass validation.
export async function GET() {
  const ads = {};
  if (isConfigured()) {
    try {
      const snap = await getDb().collection('ads').get();
      snap.forEach((d) => {
        const r = validateAd(d.id, d.data());
        if (r.ok && r.value.type !== 'none') ads[d.id] = r.value;
      });
    } catch {
      // serve no ads rather than an error
    }
  }
  return Response.json({ ads }, { headers: { 'cache-control': 'public, max-age=60' } });
}
