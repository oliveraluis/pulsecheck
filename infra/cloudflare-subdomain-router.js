/**
 * Cloudflare Worker — Subdomain Router for PulseCheck (QA vs Production)
 *
 * Routes a single free wildcard SSL zone (*.pulsecheck.pe):
 *   - qa.pulsecheck.pe / *-qa.pulsecheck.pe  -> Render QA origin
 *   - pulsecheck.pe / www / <slug>.pulsecheck.pe -> Render Production origin
 *
 * Configure Worker env vars in Cloudflare Dashboard:
 *   BASE_DOMAIN = "pulsecheck.pe"
 *   QA_ORIGIN   = "https://pulsecheck-qa.onrender.com"
 *   PROD_ORIGIN = "https://pulsecheck-prod.onrender.com"
 *
 * Attach Worker route: *pulsecheck.pe/*
 */

export default {
  async fetch(request, env) {
    const baseDomain = String(env.BASE_DOMAIN || 'pulsecheck.pe').toLowerCase().trim();
    const qaOrigin = String(env.QA_ORIGIN || 'https://pulsecheck-qa.onrender.com').replace(/\/+$/, '');
    const prodOrigin = String(env.PROD_ORIGIN || 'https://pulsecheck-prod.onrender.com').replace(/\/+$/, '');

    const incomingUrl = new URL(request.url);
    const host = incomingUrl.hostname.toLowerCase();

    // Strict allowlist check to prevent open-proxy abuse
    const isAllowedHost = host === baseDomain || host.endsWith(`.${baseDomain}`);
    if (!isAllowedHost) {
      return new Response('Forbidden host', { status: 403 });
    }

    const sub = host === baseDomain ? '' : host.slice(0, -(baseDomain.length + 1));
    const isQaHost = sub === 'qa' || sub.endsWith('-qa');
    const targetBase = isQaHost ? qaOrigin : prodOrigin;

    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, targetBase);
    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-Host', host);
    headers.set('X-PulseCheck-Env', isQaHost ? 'qa' : 'production');

    return fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  },
};
