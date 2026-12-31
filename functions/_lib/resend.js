// Requires RESEND_API_KEY set as a Cloudflare Pages environment variable
// (Production environment) and multiportllc.com verified in Resend.
// `from`, `text`, `replyTo` and `headers` are optional (the newsletter needs List-Unsubscribe headers).
export async function sendEmail(apiKey, { to, subject, html, text, from, replyTo, headers }) {
  if (!apiKey) return { success: false, reason: 'not-configured' };

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: from || 'Multiport <noreply@multiportllc.com>',
        to: [to],
        subject,
        html,
        ...(text ? { text } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(headers ? { headers } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { success: false, reason: `resend-${res.status}: ${body.slice(0, 200)}` };
    }
    return { success: true };
  } catch (e) {
    return { success: false, reason: 'network-error' };
  }
}
