// Global leaderboard for a small curated set of games. Scores are public
// and self-reported by the client — this is not cheat-proof, just a fun
// board, so validation here is about sane limits, not anti-cheat.

const ALLOWED_GAMES = new Set([
  'snake', '2048', 'dino', 'flappy', 'tetris', 'memory', '8bitchallenge', 'geometry',
  'supersprint',
]);

// Names containing any of these (case-insensitive) are rejected.
const BLOCKED_NAME_SUBSTRINGS = ['atlas', 'bussa'];
function isBlockedName(name) {
  const lower = name.toLowerCase();
  return BLOCKED_NAME_SUBSTRINGS.some((s) => lower.includes(s));
}

// Self-healing schema: creates the tables this endpoint needs if a manual
// migration hasn't been run yet (or only ran partially). CREATE TABLE/INDEX
// IF NOT EXISTS is a cheap no-op once the schema is already in place.
let schemaReady = false;
let hasBoss = false;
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
  // scores.owner identifies who a row belongs to (account or per-browser id)
  // so a resubmit can update that one row instead of adding a duplicate.
  // SQLite has no "ADD COLUMN IF NOT EXISTS", so just swallow the
  // "duplicate column" error once the column already exists.
  try {
    await env.DB.prepare('ALTER TABLE scores ADD COLUMN owner TEXT').run();
  } catch (e) {}
  try {
    await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_scores_game_owner ON scores (game, owner)').run();
  } catch (e) {}
  // scores.boss marks players who beat a game's boss (used by Super Sprint).
  // Confirm the column really exists rather than trusting the ALTER, so a
  // failed migration degrades to "no crowns" instead of breaking every board.
  try {
    await env.DB.prepare('ALTER TABLE scores ADD COLUMN boss INTEGER NOT NULL DEFAULT 0').run();
  } catch (e) {}
  try {
    const info = await env.DB.prepare('PRAGMA table_info(scores)').all();
    hasBoss = !!(info.results || []).some((c) => c.name === 'boss');
  } catch (e) {
    hasBoss = false;
  }
  schemaReady = true;
}

function topScoresSql() {
  return 'SELECT name, score' + (hasBoss ? ', boss' : '') +
    ' FROM scores WHERE game = ?1 ORDER BY score DESC, created_at ASC LIMIT 10';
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

    const { results } = await env.DB.prepare(topScoresSql()).bind(game).all();

    return Response.json({ scores: results || [] }, { headers });
  } catch (e) {
    return Response.json({ error: 'Server error.' }, { status: 500, headers });
  }
}

export async function onRequestPost({ request, env }) {
  const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
  try {
    await ensureSchema(env);
    const { game, name, score, owner, boss } = await request.json();
    if (!ALLOWED_GAMES.has(game)) return Response.json({ error: 'Unknown game.' }, { status: 400, headers });

    const cleanName = (name || '').trim().slice(0, 20);
    if (!cleanName) return Response.json({ error: 'Please enter a name.' }, { status: 400, headers });
    if (isBlockedName(cleanName)) return Response.json({ error: 'That name is not allowed.' }, { status: 400, headers });

    const cleanScore = Math.floor(Number(score));
    if (!Number.isFinite(cleanScore) || cleanScore < 0 || cleanScore > 100000000)
      return Response.json({ error: 'Invalid score.' }, { status: 400, headers });

    const cleanOwner = (typeof owner === 'string' ? owner : '').trim().slice(0, 100) || null;
    // 1 when the player beat the game's boss on this run (only stored if the
    // boss column exists).
    const cleanBoss = hasBoss && (boss === true || boss === 1) ? 1 : 0;

    const ip = request.headers.get('CF-Connecting-IP') || '';
    const rl = await checkRateLimit(env, ip, 20, 60 * 60 * 1000);
    if (!rl.allowed) return Response.json({ error: 'Too many submissions, try again later.' }, { status: 429, headers });

    // A row this same owner already has for this game gets updated in
    // place, but only by a strictly higher score; a lower or equal score
    // never replaces their best. Only a genuinely new player adds a row.
    const existing = cleanOwner
      ? await env.DB.prepare(
          'SELECT id, score' + (hasBoss ? ', boss' : '') + ' FROM scores WHERE game = ?1 AND owner = ?2'
        ).bind(game, cleanOwner).first()
      : null;

    let improved = true;
    let best = cleanScore;
    if (existing) {
      if (cleanScore > existing.score) {
        // The score < ?2 guard keeps this safe if two submissions race. The
        // boss crown is sticky: once earned, a later run never removes it.
        if (hasBoss) {
          await env.DB.prepare(
            'UPDATE scores SET name = ?1, score = ?2, created_at = ?3, ' +
            'boss = CASE WHEN boss = 1 OR ?5 = 1 THEN 1 ELSE 0 END WHERE id = ?4 AND score < ?2'
          ).bind(cleanName, cleanScore, Date.now(), existing.id, cleanBoss).run();
        } else {
          await env.DB.prepare(
            'UPDATE scores SET name = ?1, score = ?2, created_at = ?3 WHERE id = ?4 AND score < ?2'
          ).bind(cleanName, cleanScore, Date.now(), existing.id).run();
        }
      } else if (cleanBoss && !existing.boss) {
        // First boss win, on a run that isn't a new best: keep the score,
        // just record the crown.
        await env.DB.prepare('UPDATE scores SET boss = 1 WHERE id = ?1').bind(existing.id).run();
        best = existing.score;
      } else {
        improved = false;
        best = existing.score;
      }
    } else if (hasBoss) {
      await env.DB.prepare(
        'INSERT INTO scores (game, name, score, owner, created_at, boss) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
      ).bind(game, cleanName, cleanScore, cleanOwner, Date.now(), cleanBoss).run();
    } else {
      await env.DB.prepare(
        'INSERT INTO scores (game, name, score, owner, created_at) VALUES (?1, ?2, ?3, ?4, ?5)'
      ).bind(game, cleanName, cleanScore, cleanOwner, Date.now()).run();
    }

    const { results } = await env.DB.prepare(topScoresSql()).bind(game).all();

    return Response.json({ success: true, improved, best, scores: results || [] }, { headers });
  } catch (e) {
    return Response.json({ error: 'Server error.' }, { status: 500, headers });
  }
}

export async function onRequestOptions() {
  return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
}
