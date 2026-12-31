// "Sign in with Multiport": remember in a cookie that THIS browser started a sign-in, then send the
// player to the sign-in site using exactly the link form it requires. They come back to the homepage
// with ?multiport_code=..., which functions/_middleware.js hands to handleMultiportReturn.
import { CONNECT_URL, STATE_COOKIE } from '../../../_lib/multiport.js';

export async function onRequestGet() {
  const headers = new Headers({ Location: CONNECT_URL });
  headers.append('Set-Cookie', `${STATE_COOKIE}=${crypto.randomUUID()}; Path=/; Max-Age=900; Secure; HttpOnly; SameSite=Lax`);
  return new Response(null, { status: 302, headers });
}
