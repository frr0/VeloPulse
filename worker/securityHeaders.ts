import { contentSecurityPolicy } from '../csp';

/**
 * The `/*` headers of public/_headers, for the responses this Worker builds
 * itself (Cloudflare applies `_headers` only to static asset responses). The
 * policy comes from csp.ts; a test checks that the two stay the same.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': contentSecurityPolicy('header'),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/** Adds the security headers the response does not already carry. */
export function withSecurityHeaders(headers: Headers): Headers {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return headers;
}
