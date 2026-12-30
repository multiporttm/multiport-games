// "Sign in with Multiport": sends the player to the Multiport sign-in site, which
// returns them to /api/auth/multiport/callback with a one-time ?multiport_code.
// A random nonce rides along in the return address and in a cookie, so the
// callback can tell that this browser started the sign-in (a code minted for
// someone else cannot be pushed onto a victim's browser).
export const MULTIPORT_ORIGIN = 'https://oauth.multiportllc.com';

export async function onRequestGet({ request }) {
  const nonce = crypto.randomUUID();
  const back = new URL('/api/auth/multiport/callback', request.url);
  back.searchParams.set('n', nonce);

  const go = new URL('/connect', MULTIPORT_ORIGIN);
  go.searchParams.set('url', back.toString());

  const headers = new Headers({ Location: go.toString() });
  headers.append('Set-Cookie', `mp_oauth_state=${nonce}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}
