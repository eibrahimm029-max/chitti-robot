import { getDb, isConfigured } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

// Open this address in a browser to see whether Firebase and Gemini are connected.
// It reveals only a status word, never a key or an error message.
export async function GET() {
  let firebase = 'not_configured';
  if (isConfigured()) {
    try {
      await getDb().collection('_health').doc('ping').get();
      firebase = 'ok';
    } catch {
      firebase = 'error';
    }
  }

  let gemini = 'not_configured';
  if (process.env.GEMINI_API_KEY) {
    try {
      // Listing models uses no generation quota.
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY },
        signal: AbortSignal.timeout(5000),
      });
      gemini = res.ok ? 'ok' : res.status === 400 || res.status === 403 ? 'key_rejected' : 'error';
    } catch {
      gemini = 'error';
    }
  }

  return Response.json({
    ok: firebase === 'ok' && gemini === 'ok',
    firebase,
    gemini,
    adminSetup: Boolean(process.env.ADMIN_SETUP_KEY),
  });
}
