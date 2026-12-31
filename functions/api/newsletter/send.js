// Sends this week's newsletter. Pages Functions cannot run on a schedule, so workers/newsletter-cron
// calls this every 15 minutes on Mondays. It is safe to call repeatedly: each person gets at most one
// issue per ISO week, and each call sends one batch (BATCH, to stay inside Worker subrequest limits).
//   POST /api/newsletter/send   Authorization: Bearer <NEWSLETTER_SEND_KEY>
//   GET  /api/newsletter/send?preview=1   (same auth) returns the email HTML without sending
import { sendEmail } from '../../_lib/resend.js';
import { ensureNewsletterSchema, isoWeek, parseGames, buildIssue, unsubscribeLink, SITE } from '../../_lib/newsletter.js';

const BATCH = 40;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function authorized(request, env) {
  const key = env.NEWSLETTER_SEND_KEY;
  if (!key || key.length < 16) return false;
  const got = request.headers.get('Authorization') || '';
  const want = `Bearer ${key}`;
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

async function loadGames(request, env) {
  const res = await env.ASSETS.fetch(new URL('/index.html', request.url));
  return parseGames(await res.text());
}

export async function onRequestGet({ request, env }) {
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  const games = await loadGames(request, env);
  const issue = buildIssue({ games, unsubscribeUrl: `${SITE}/api/newsletter/unsubscribe?token=PREVIEW`, username: 'Alex', address: env.NEWSLETTER_POSTAL_ADDRESS });
  return new Response(issue.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function onRequestPost({ request, env }) {
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  await ensureNewsletterSchema(env.DB);
  const week = isoWeek();
  const games = await loadGames(request, env);
  if (games.length < 6) return json({ error: 'could_not_read_games' }, 500);

  const { results } = await env.DB.prepare(
    `SELECT s.user_id, s.token, u.email, u.username
       FROM newsletter_subscribers s JOIN users u ON u.id = s.user_id
      WHERE s.unsubscribed_at IS NULL AND (s.last_issue IS NULL OR s.last_issue != ?1)
      ORDER BY s.user_id LIMIT ${BATCH}`
  ).bind(week).all();

  let sent = 0, failed = 0;
  for (const row of results) {
    const link = unsubscribeLink(row.token);
    const issue = buildIssue({ games, unsubscribeUrl: link, username: row.username, address: env.NEWSLETTER_POSTAL_ADDRESS });
    const r = await sendEmail(env.RESEND_API_KEY, {
      to: row.email,
      subject: issue.subject,
      html: issue.html,
      text: issue.text,
      from: 'Multiport <newsletter@multiportllc.com>',
      replyTo: 'support@multiportllc.com',
      headers: {
        'List-Unsubscribe': `<${link}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    if (r.success) {
      await env.DB.prepare('UPDATE newsletter_subscribers SET last_issue = ?1 WHERE user_id = ?2').bind(week, row.user_id).run();
      sent++;
    } else {
      failed++;
      if (r.reason === 'not-configured') return json({ error: 'resend_not_configured', week }, 500);
    }
  }
  const left = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM newsletter_subscribers WHERE unsubscribed_at IS NULL AND (last_issue IS NULL OR last_issue != ?1)'
  ).bind(week).first();
  return json({ week, sent, failed, remaining: left ? left.n : 0 });
}
