// Global leaderboard for a small curated set of games. Scores are public
// and self-reported by the client — this is not cheat-proof, just a fun
// board, so validation here is about sane limits, not anti-cheat.

const ALLOWED_GAMES = new Set([
  'snake', '2048', 'dino', 'flappy', 'tetris', 'memory', '8bitchallenge', 'geometry',
]);

// Self-healing schema: creates the tables this endpoint needs if a manual
// migration hasn't been run yet (or only ran partially). CREATE TABLE/INDEX
// IF NOT EXISTS is a cheap no-op once the schema is already in place.
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game TEXT NOT NULL,
      name TEXT NOT NULL,
      score INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    )`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_scores_game_score ON scores (game, score DESC)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS score_rate_limit (
      ip TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      window_start INTEGER NOT NULL
    )`),
  ]);
  schemaReady = true;
}

async function checkRateLimit(env, ip, maxAttempts, windowMs) {
  if (!ip || !env.DB) return { allowed: true };
  const now = Date.now();
  const row = await env.DB.prepare('SELECT attempts, window_start FROM score_rate_limit WHERE ip=?1').bind(ip).first();

  if (!row || now - row.window_start > windowMs) {
    await env.DB.prepare(
      `INSERT INTO score_rate_limit (ip, attempts, window_start) VALUES (?1,1,?2)
       ON CONFLICT(ip) DO UPDATE SET attempts=1, window_start=?2`
    ).bind(ip, now).run();
    return { allowed: true };
  }

  if (row.attempts >= maxAttempts) return { allowed: false };

  await env.DB.prepare('UPDATE score_rate_limit SET attempts = attempts + 1 WHERE ip=?1').bind(ip).run();
  return { allowed: true };
}

export async function onRequestGet({ request, env }) {
  const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
  try {
    await ensureSchema(env);
    const game = (new URL(request.url).searchParams.get('game') || '').trim();
    if (!ALLOWED_GAMES.has(game)) return Response.json({ error: 'Unknown game.' }, { status: 400, headers });

    const { results } = await env.DB.prepare(
      'SELECT name, score FROM scores WHERE game = ?1 ORDER BY score DESC, created_at ASC LIMIT 10'
    ).bind(game).all();

    return Response.json({ scores: results || [] }, { headers });
  } catch (e) {
    return Response.json({ error: 'Server error.' }, { status: 500, headers });
  }
}

export async function onRequestPost({ request, env }) {
  const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
  try {
    await ensureSchema(env);
    const { game, name, score } = await request.json();
    if (!ALLOWED_GAMES.has(game)) return Response.json({ error: 'Unknown game.' }, { status: 400, headers });

    const cleanName = (name || '').trim().slice(0, 20);
    if (!cleanName) return Response.json({ error: 'Please enter a name.' }, { status: 400, headers });

    const cleanScore = Math.floor(Number(score));
    if (!Number.isFinite(cleanScore) || cleanScore < 0 || cleanScore > 100000000)
      return Response.json({ error: 'Invalid score.' }, { status: 400, headers });

    const ip = request.headers.get('CF-Connecting-IP') || '';
    const rl = await checkRateLimit(env, ip, 20, 60 * 60 * 1000);
    if (!rl.allowed) return Response.json({ error: 'Too many submissions, try again later.' }, { status: 429, headers });

    await env.DB.prepare(
      'INSERT INTO scores (game, name, score, created_at) VALUES (?1, ?2, ?3, ?4)'
    ).bind(game, cleanName, cleanScore, Date.now()).run();

    const { results } = await env.DB.prepare(
      'SELECT name, score FROM scores WHERE game = ?1 ORDER BY score DESC, created_at ASC LIMIT 10'
    ).bind(game).all();

    return Response.json({ success: true, scores: results || [] }, { headers });
  } catch (e) {
    return Response.json({ error: 'Server error.' }, { status: 500, headers });
  }
}

export async function onRequestOptions() {
  return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
}
