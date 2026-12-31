// Calls the Multiport Games newsletter sender on a schedule (Pages Functions cannot run on their own).
export default {
  async scheduled(event, env) {
    if (!env.NEWSLETTER_SEND_KEY) throw new Error('NEWSLETTER_SEND_KEY is not set');
    for (let i = 0; i < 6; i++) { // a few batches per run, in case there are many subscribers
      const res = await fetch('https://games.multiportllc.com/api/newsletter/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.NEWSLETTER_SEND_KEY}` },
      });
      const body = await res.text();
      console.log('newsletter send', res.status, body);
      if (!res.ok) throw new Error(`send failed: ${res.status} ${body.slice(0, 200)}`);
      let out; try { out = JSON.parse(body); } catch (e) { break; }
      if (!out.remaining) break;
    }
  },
};
