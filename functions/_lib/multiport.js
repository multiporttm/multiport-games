// "Sign in with Multiport" for the Games site. The sign-in site shares multiport-games-db, so the
// "sub" it returns is users.id and every account already has a real email address.
import { subscribeUser } from './newsletter.js';

export const MULTIPORT_ORIGIN = 'https://oauth.multiportllc.com';
export const SITE_ORIGIN = 'https://games.multiportllc.com';
// The sign-in link must be exactly this form, or the sign-in site will not show the newsletter box.
export const CONNECT_URL = `${MULTIPORT_ORIGIN}/connect?url=${encodeURIComponent(SITE_ORIGIN + '/')}`;
export const STATE_COOKIE = 'mp_oauth_state';

function parseCookie(header, name) {
  if (!header) return null;
  const found = header.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

// People come back to https://games.multiportllc.com/?multiport_code=CODE (and, if they ticked the
// box, &multiport_newsletter=1, which is IGNORED: only the verify answer is trusted).
export async function handleMultiportReturn({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('multiport_code') || '';
  const clear = `${STATE_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax`;
  const finish = (path) => {
    const headers = new Headers({ Location: new URL(path, request.url).toString() });
    headers.append('Set-Cookie', clear);
    return new Response(null, { status: 302, headers });
  };
  const fail = (msg) => finish(`/login.html?g_error=${encodeURIComponent(msg)}`);

  // The cookie is set only by /api/auth/multiport/start in this browser, so a code someone else
  // minted cannot be pushed onto a browser that never started a sign-in here.
  if (!parseCookie(request.headers.get('Cookie'), STATE_COOKIE)) {
    return fail('Please start from the Sign in with Multiport button on this site.');
  }
  if (!code || code.length > 200) return fail('Multiport sign-in failed. Please try again.');

  try {
    // One call. The code works once and expires after 10 minutes.
    const verify = new URL('/connect/verify', MULTIPORT_ORIGIN);
    verify.searchParams.set('site', SITE_ORIGIN);
    verify.searchParams.set('code', code);
    const res = await fetch(verify.toString());
    if (!res.ok) return fail('Multiport sign-in failed. Please try again.');
    const who = await res.json();
    if (!who || !/^\d{1,15}$/.test(String(who.sub)) || !who.username) return fail('Multiport sign-in failed. Please try again.');
    const id = Number(who.sub);

    const user = await env.DB.prepare('SELECT id, username FROM users WHERE id = ?1').bind(id).first();
    if (!user) return fail('Multiport sign-in failed. Please try again.');

    // "newsletter" is only present (and true) if they ticked the box. Never trust the URL for this.
    if (who.newsletter === true) await subscribeUser(env.DB, user.id);

    return finish(`/login.html?g_user=${encodeURIComponent(user.username)}`);
  } catch (e) {
    return fail('Multiport sign-in failed. Please try again.');
  }
}
