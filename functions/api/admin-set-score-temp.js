// Temporary one-time admin endpoint to change one leaderboard row's score,
// matched by exact (game, name, old score). Deployed, used once, then removed.
const SECRET = 'ehNMIEdUhi9bcilFPg3dsQ7wYMcLaS-AqRHvfk4u438';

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
  const res = await env.DB.prepare(
    'UPDATE scores SET score=?4 WHERE game=?1 AND name=?2 AND score=?3'
  ).bind(body.game, body.name, body.oldScore, body.newScore).run();
  return new Response(JSON.stringify({ changes: res.meta.changes }), { status: 200 });
}
