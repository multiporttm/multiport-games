// Newsletter subscribers. Accounts live in the shared multiport-games-db, so a subscriber is just a
// users.id plus an unsubscribe token. The email address is always read from the users table at send
// time, so a changed address is picked up and no copy is kept here.
export const SITE = 'https://games.multiportllc.com';

let schemaReady = false;
export async function ensureNewsletterSchema(db) {
  if (schemaReady) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    user_id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    subscribed_at INTEGER NOT NULL,
    unsubscribed_at INTEGER,
    last_issue TEXT
  )`).run();
  schemaReady = true;
}

export function newToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Called only when the sign-in site's verify answer says newsletter:true. Ticking again after
// unsubscribing resubscribes (it is an explicit new choice); not ticking never unsubscribes anyone.
export async function subscribeUser(db, userId) {
  await ensureNewsletterSchema(db);
  const now = Date.now();
  await db.prepare(
    `INSERT INTO newsletter_subscribers (user_id, token, subscribed_at) VALUES (?1, ?2, ?3)
     ON CONFLICT(user_id) DO UPDATE SET
       subscribed_at = CASE WHEN unsubscribed_at IS NOT NULL THEN ?3 ELSE subscribed_at END,
       unsubscribed_at = NULL`
  ).bind(userId, newToken(), now).run();
}

export async function unsubscribeByToken(db, token) {
  await ensureNewsletterSchema(db);
  if (!/^[0-9a-f]{64}$/.test(token || '')) return false;
  const r = await db.prepare(
    'UPDATE newsletter_subscribers SET unsubscribed_at = ?1 WHERE token = ?2 AND unsubscribed_at IS NULL'
  ).bind(Date.now(), token).run();
  const row = await db.prepare('SELECT 1 AS ok FROM newsletter_subscribers WHERE token = ?1').bind(token).first();
  return !!row; // true for a known token, even if it was already unsubscribed
}

// ISO week label like 2027-W01, used so each person gets at most one email per week.
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The newest games are the last entries of the GAMES array in index.html (new games are appended).
export function parseGames(indexHtml) {
  const out = [];
  const re = /\{\s*id:'([a-z0-9]+)',\s*name:(?:'([^']*)'|"([^"]*)")/g;
  let m;
  while ((m = re.exec(indexHtml))) out.push({ id: m[1], name: m[2] ?? m[3] });
  return out;
}

export function buildIssue({ games, unsubscribeUrl, username, address }) {
  const total = games.length;
  const fresh = games.slice(-6).reverse();
  const subject = `New this week on Multiport Games: ${fresh[0] ? fresh[0].name : 'new games'} and more`;
  const rows = fresh.map((g) => `
    <td style="width:33%;padding:6px;vertical-align:top;text-align:center">
      <a href="${SITE}/games/${g.id}" style="text-decoration:none;color:#14121a">
        <img src="${SITE}/thumbs/${g.id}.jpg" width="150" height="150" alt="" style="display:block;width:100%;max-width:150px;height:auto;border-radius:14px;margin:0 auto 8px">
        <span style="font-weight:700;font-size:14px;line-height:1.3">${esc(g.name)}</span>
      </a>
    </td>`);
  const grid = [];
  for (let i = 0; i < rows.length; i += 3) grid.push('<tr>' + rows.slice(i, i + 3).join('') + '</tr>');
  const html = `<!doctype html><html><body style="margin:0;background:#f5f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14121a">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="text-align:center;font-size:22px;font-weight:800;letter-spacing:-.5px;margin-bottom:18px">Multiport <span style="color:#e8475f">Games</span></div>
  <div style="background:#fff;border-radius:20px;padding:26px 20px">
    <h1 style="margin:0 0 8px;font-size:22px;line-height:1.2">Fresh games this week${username ? ', ' + esc(username) : ''}</h1>
    <p style="margin:0 0 18px;color:#4a4752;font-size:15px;line-height:1.5">The newest additions to our library of ${total.toLocaleString('en-US')} free browser games. No downloads, no signup.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${grid.join('')}</table>
    <div style="text-align:center;margin-top:22px"><a href="${SITE}/" style="display:inline-block;background:#e8475f;color:#fff;text-decoration:none;font-weight:800;padding:13px 28px;border-radius:999px">Play now</a></div>
  </div>
  <p style="margin:18px 8px 0;text-align:center;color:#6a6772;font-size:12px;line-height:1.6">
    You get this email because you ticked "Subscribe to the newsletter" when you signed in with Multiport.<br>
    <a href="${unsubscribeUrl}" style="color:#6a6772">Unsubscribe</a>${address ? '<br>' + esc(address) : ''}
  </p>
</div></body></html>`;
  const text = `Fresh games this week\n\n${fresh.map((g) => `- ${g.name}: ${SITE}/games/${g.id}`).join('\n')}\n\nPlay now: ${SITE}/\n\nYou get this email because you ticked "Subscribe to the newsletter" when you signed in with Multiport.\nUnsubscribe: ${unsubscribeUrl}${address ? '\n' + address : ''}\n`;
  return { subject, html, text };
}

export function unsubscribeLink(token) {
  return `${SITE}/api/newsletter/unsubscribe?token=${token}`;
}
