import { MULTIPORT_ORIGIN } from './start.js';

function parseCookie(header, name) {
  if (!header) return null;
  const found = header.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function randomHex(len) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Adds the column the first time this runs (a cheap no-op afterwards), so no
// manual migration is needed. A failure here is tolerated only if the column
// already exists.
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  try { await db.prepare('ALTER TABLE users ADD COLUMN multiport_id TEXT').run(); } catch (e) { /* already there */ }
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_multiport_id ON users(multiport_id)').run();
  schemaReady = true;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('multiport_code');
  const nonce = url.searchParams.get('n');
  const cookieNonce = parseCookie(request.headers.get('Cookie'), 'mp_oauth_state');

  const clear = 'mp_oauth_state=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax';
  const finish = (path) => {
    const headers = new Headers({ Location: new URL(path, request.url).toString() });
    headers.append('Set-Cookie', clear);
    return new Response(null, { status: 302, headers });
  };
  const fail = (msg) => finish(`/login.html?g_error=${encodeURIComponent(msg)}`);

  // The player may have pressed "Don't allow" (no code comes back).
  if (!code) return fail('Multiport sign-in was cancelled.');
  if (!nonce || !cookieNonce || nonce !== cookieNonce) return fail('Multiport sign-in failed. Please try again.');
  if (code.length > 200) return fail('Multiport sign-in failed. Please try again.');

  try {
    // Server-to-server: the code is single use and tied to this site's address.
    const verify = new URL('/connect/verify', MULTIPORT_ORIGIN);
    verify.searchParams.set('site', url.origin);
    verify.searchParams.set('code', code);
    const res = await fetch(verify.toString());
    if (!res.ok) return fail('Multiport sign-in failed. Please try again.');
    const who = await res.json();
    if (!who || !who.sub || !who.username) return fail('Multiport sign-in failed. Please try again.');

    const sub = String(who.sub).slice(0, 100);
    await ensureSchema(env.DB);

    // Accounts are matched ONLY by the Multiport account id. A matching username
    // or email on an existing Games account is never enough to log into it.
    let user = await env.DB.prepare('SELECT username FROM users WHERE multiport_id = ?1').bind(sub).first();
    if (!user) {
      const base = String(who.username).replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'player';
      let username = base;
      let n = 0;
      while (await env.DB.prepare('SELECT 1 FROM users WHERE username = ?1 COLLATE NOCASE').bind(username).first()) {
        n++;
        username = `${base.slice(0, 17)}${n}`;
      }
      // The Games users table requires an email; Multiport does not share one, so
      // this is an unusable placeholder (.invalid can never receive mail).
      const placeholderEmail = `multiport-${sub}@multiport.invalid`;
      await env.DB.prepare(
        'INSERT INTO users (username, email, password_hash, multiport_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)'
      ).bind(username, placeholderEmail, randomHex(32), sub, Date.now()).run();
      user = { username };
    }
    return finish(`/login.html?g_user=${encodeURIComponent(user.username)}`);
  } catch (e) {
    return fail('Multiport sign-in failed. Please try again.');
  }
}
