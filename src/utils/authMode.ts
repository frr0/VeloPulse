// The landing page links to /?mode=signin and /?mode=signup to preselect the
// login tab; the password reset email links to /?mode=reset-password. The value is read once at startup and removed from the address bar,
// so a user who is already signed in does not keep ?mode=signin in the URL.

export type AuthMode = 'signin' | 'signup' | 'reset';

/** Returns the auth mode in `href` and the same URL without the `mode` parameter. */
export function splitAuthMode(href: string): { mode: AuthMode | null; url: string | null } {
  const url = new URL(href);
  if (!url.searchParams.has('mode')) return { mode: null, url: null };
  const value = url.searchParams.get('mode');
  url.searchParams.delete('mode');
  const mode = value === 'signup' || value === 'signin' ? value : value === 'reset-password' ? 'reset' : null;
  return { mode, url: `${url.pathname}${url.search}${url.hash}` };
}

let initialMode: AuthMode | null = null;

/** Reads ?mode= from the current URL and removes it from the address bar. Call once at startup. */
export function takeAuthModeFromUrl(): void {
  if (typeof window === 'undefined') return;
  const { mode, url } = splitAuthMode(window.location.href);
  initialMode = mode;
  if (url !== null) window.history.replaceState(window.history.state, '', url);
}

export function getInitialAuthMode(): AuthMode | null {
  return initialMode;
}
