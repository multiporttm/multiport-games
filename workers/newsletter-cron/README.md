# Weekly newsletter scheduler

Sends the Multiport Games newsletter every Monday. The email itself is built and sent by the games
site (`/api/newsletter/send`); this tiny Worker only wakes up on a schedule and calls it.

## One-time setup

1. **Games Pages project** → Settings → Variables and Secrets (Production):
   - `NEWSLETTER_SEND_KEY` (Secret): a long random value, 32+ characters.
   - `NEWSLETTER_POSTAL_ADDRESS` (optional text): your mailing address, shown in the email footer.
     Marketing email normally needs one (CAN-SPAM), so fill this in.
   - `RESEND_API_KEY` must already be set (the games site uses it for emails).
2. **Deploy this Worker** (`workers/newsletter-cron`): from that folder run `npx wrangler deploy`, or in
   Cloudflare → Workers & Pages → Create → import the repo and set the root directory to
   `workers/newsletter-cron`.
3. In the Worker → Settings → Variables and Secrets, add the Secret `NEWSLETTER_SEND_KEY` with the
   **same** value as in step 1.

## Checking it

- Preview the email without sending: open `https://games.multiportllc.com/api/newsletter/send?preview=1` with the
  header `Authorization: Bearer <key>` (for example with `curl -H "Authorization: Bearer KEY" URL`).
- Send now: `curl -X POST -H "Authorization: Bearer KEY" https://games.multiportllc.com/api/newsletter/send`
  (it sends one batch of 40; each person gets at most one issue per ISO week).
- If the Cloudflare bot challenge blocks the Worker's request, add a WAF skip rule for the path
  `/api/newsletter/send`.
