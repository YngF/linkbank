import { type Handle, type RequestEvent } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { building } from '$app/environment';
import { runMigrations } from '$lib/server/db/migrate';
import { validateSession, needsSetup, sessionCookieName } from '$lib/server/auth';
import { backfillNoteEncryption } from '$lib/server/notes-crypto';
import { purgeOldTrash } from '$lib/server/trash';
import { startLinkCheckScheduler } from '$lib/server/linkcheck';
import { startCurrencyScheduler } from '$lib/server/currency';

// Run migrations, encrypt legacy plaintext notes, and purge stale trash once,
// on the first request after boot; then start the link-rot scheduler.
let migrated: Promise<void> | null = null;
async function init() {
  await runMigrations();
  await backfillNoteEncryption();
  await purgeOldTrash();
  if (!building) {
    startLinkCheckScheduler();
    startCurrencyScheduler();
  }
}

const AUTH_PATHS = new Set(['/login', '/setup', '/register']);

/**
 * The Strict-Transport-Security value, built once at boot.
 *
 * `includeSubDomains` is on by default because scanners (and every hardening
 * guide) treat a bare max-age as incomplete, and because LinkBank usually sits
 * on a host of its own. It is an opt-out rather than a constant: the directive
 * applies to every subdomain of the host for the whole max-age, so an instance
 * at an apex domain that also serves plain-http subdomains has to turn it off.
 *
 *   HSTS_MAX_AGE=0                 disables the header entirely
 *   HSTS_INCLUDE_SUBDOMAINS=false  sends a bare max-age
 */
const HSTS = (() => {
  const maxAge = Number(env.HSTS_MAX_AGE ?? 31536000);
  if (!Number.isFinite(maxAge) || maxAge <= 0) return '';
  const sub = !/^(0|false|no|off)$/i.test(env.HSTS_INCLUDE_SUBDOMAINS ?? '');
  return `max-age=${maxAge}` + (sub ? '; includeSubDomains' : '');
})();

/**
 * Security headers set on every response LinkBank sends.
 *
 * The Content-Security-Policy itself is configured in `svelte.config.js` so
 * SvelteKit can nonce its own inline scripts; these are the rest.
 *
 * HSTS only goes out over https — `event.url` follows ORIGIN, so a LAN
 * instance served over plain http never tells a browser to pin https and lock
 * itself out.
 */
function securityHeaders(headers: Headers, event: RequestEvent) {
  headers.set('X-Frame-Options', 'DENY'); // paired with CSP frame-ancestors
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (HSTS && event.url.protocol === 'https:') {
    headers.set('Strict-Transport-Security', HSTS);
  }
}

/** A redirect that still carries the security headers (SvelteKit's thrown
 *  `redirect()` bypasses anything we would do to the response here). */
function guardedRedirect(event: RequestEvent, location: string): Response {
  const headers = new Headers({ location });
  securityHeaders(headers, event);
  return new Response(null, { status: 303, headers });
}

export const handle: Handle = async ({ event, resolve }) => {
  if (!migrated) migrated = init();
  await migrated;

  // Resolve the session from the cookie.
  const token = event.cookies.get(sessionCookieName);
  const user = token ? await validateSession(token) : null;
  event.locals.user = user;
  event.locals.userId = user?.id ?? null;

  const path = event.url.pathname;
  const isApi = path.startsWith('/api');
  // Invite-redemption pages are reachable while logged out (like login/setup).
  const isAuthPage = AUTH_PATHS.has(path) || path.startsWith('/invite');

  if (!user && !isApi) {
    // No session: send to first-run setup if the instance has no admin yet,
    // otherwise to login. Auth pages themselves stay reachable.
    if (await needsSetup()) {
      if (path !== '/setup') return guardedRedirect(event, '/setup');
    } else if (!isAuthPage) {
      return guardedRedirect(event, '/login');
    }
  } else if (user && isAuthPage) {
    // Already signed in — no reason to see login/setup.
    return guardedRedirect(event, '/');
  }

  // API routes enforce their own 401 via respond.handle(); pages are guarded above.
  const response = await resolve(event);
  securityHeaders(response.headers, event);
  return response;
};
