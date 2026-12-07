// Temporary, one-time-use endpoint to wipe the scores table while the
// leaderboard feature was new and only held test data. Protected by a
// random secret known only for this single use; delete this file once used.
const ONE_TIME_SECRET = 'VLGI1dC0SepOBtWr1YwdgKGlOUx_aVTTR0FYwA1jUNw';

export async function onRequestPost({ request, env }) {
  const headers = { 'Content-Type': 'application/json' };
  const { secret } = await request.json().catch(() => ({}));
  if (secret !== ONE_TIME_SECRET) return Response.json({ error: 'forbidden' }, { status: 403, headers });

  await env.DB.prepare('DELETE FROM scores').run();
  return Response.json({ success: true }, { headers });
}
