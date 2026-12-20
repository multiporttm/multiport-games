// Temporary one-time admin endpoint to delete specific leaderboard rows by
// exact (game, name, score) match. Deployed, used once, then removed.
const SECRET = 'EJBjcxfZJ7nl79GUo9m7WAz81lMgHFP6nRLAEonPtcE';

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: 'bad json' }), { status: 400 });
  }
  if (body.secret !== SECRET) {
    return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 });
  }
  const rows = Array.isArray(body.rows) ? body.rows : [];
  const results = [];
  for (const r of rows) {
    const res = await env.DB.prepare(
      'DELETE FROM scores WHERE game=?1 AND name=?2 AND score=?3'
    ).bind(r.game, r.name, r.score).run();
    results.push({ game: r.game, name: r.name, score: r.score, changes: res.meta.changes });
  }
  return new Response(JSON.stringify({ results }), { status: 200 });
}
