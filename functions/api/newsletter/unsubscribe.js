// Unsubscribe link in every newsletter. GET only shows a confirm button (mail scanners open links, so a
// GET must not unsubscribe anyone). POST unsubscribes: the button posts here, and mail apps that support
// "one-click unsubscribe" (List-Unsubscribe-Post) post here too.
import { unsubscribeByToken } from '../../_lib/newsletter.js';

const page = (title, body, status = 200) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14121a}
.c{max-width:420px;margin:20px;background:#fff;border-radius:22px;padding:30px 26px;text-align:center;box-shadow:0 10px 30px rgba(20,18,26,.12)}
h1{margin:0 0 10px;font-size:1.4rem}p{margin:0 0 18px;color:#4a4752;line-height:1.5}
button,a.b{display:inline-block;border:0;border-radius:999px;background:#e8475f;color:#fff;font:inherit;font-weight:800;padding:13px 28px;cursor:pointer;text-decoration:none}</style></head>
<body><div class="c">${body}</div></body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestGet({ request }) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!/^[0-9a-f]{64}$/.test(token)) return page('Unsubscribe', '<h1>This link is not valid</h1><p>Open the unsubscribe link from the newsletter email again.</p>', 400);
  return page('Unsubscribe', `<h1>Unsubscribe from the newsletter?</h1><p>You will stop getting the weekly Multiport Games email.</p>
<form method="post" action="/api/newsletter/unsubscribe?token=${token}"><button type="submit">Unsubscribe</button></form>`);
}

export async function onRequestPost({ request, env }) {
  const token = new URL(request.url).searchParams.get('token') || '';
  const known = await unsubscribeByToken(env.DB, token);
  if (!known) return page('Unsubscribe', '<h1>This link is not valid</h1><p>Open the unsubscribe link from the newsletter email again.</p>', 400);
  return page('Unsubscribed', '<h1>You are unsubscribed</h1><p>You will not get the weekly newsletter any more. You can subscribe again any time from the tick box when you sign in with Multiport.</p><a class="b" href="/">Back to the games</a>');
}
