export const dynamic = 'force-dynamic';

// Very light check for Render's health monitor. It touches nothing else.
export async function GET() {
  return Response.json({ ok: true });
}
