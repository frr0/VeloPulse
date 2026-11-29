/**
 * Every call to the authentication provider (Supabase Auth). The rest of the
 * app imports only from here, so changing provider touches this file.
 *
 * Google sign-in uses PKCE (`flowType` in ./supabase/client.ts).
 */
import { isSupabaseConfigured, supabase } from './supabase/client';
import { t } from '../i18n';

export interface AuthUser {
  id: string;
  email?: string;
}

export const isAuthConfigured = isSupabaseConfigured;

function requireAuth() {
  if (!supabase) throw new Error(t('Supabase is not configured.'));
  return supabase.auth;
}

const toUser = (user: { id: string; email?: string } | undefined | null): AuthUser | null =>
  user ? { id: user.id, email: user.email } : null;

/** The signed-in user restored from the stored session, or null. */
export async function getSessionUser(): Promise<AuthUser | null> {
  const { data } = await requireAuth().getSession();
  return toUser(data.session?.user);
}

/** The session JWT the Worker expects in the Authorization header, or null. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await requireAuth().getSession();
  return data.session?.access_token ?? null;
}

/** Calls `listener` on every session change. Returns the unsubscribe function. */
export function onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
  const { data } = requireAuth().onAuthStateChange((_event, session) => listener(toUser(session?.user)));
  return () => data.subscription.unsubscribe();
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await requireAuth().signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signUpWithPassword(
  email: string,
  password: string,
  fullName: string | undefined,
  emailRedirectTo: string
): Promise<{ needsEmailConfirmation: boolean }> {
  const { data, error } = await requireAuth().signUp({
    email: email.trim(),
    password,
    options: {
      data: fullName?.trim() ? { full_name: fullName.trim() } : undefined,
      emailRedirectTo,
    },
  });
  if (error) throw error;
  return { needsEmailConfirmation: !data.session };
}

/**
 * Starts Google sign-in. With `skipBrowserRedirect` (phone app) nothing navigates
 * and the caller opens the returned URL itself.
 */
export async function signInWithGoogle(options: {
  redirectTo: string;
  skipBrowserRedirect?: boolean;
}): Promise<string | null> {
  const { data, error } = await requireAuth().signInWithOAuth({ provider: 'google', options });
  if (error) throw error;
  return data?.url ?? null;
}

/** Finishes Google sign-in with the one-time code of the return link. */
export async function exchangeCodeForSession(code: string): Promise<void> {
  const { error } = await requireAuth().exchangeCodeForSession(code);
  if (error) throw error;
}

/** `local` drops the session on this device without asking the server. */
export async function signOut(scope?: 'local'): Promise<void> {
  const { error } = await requireAuth().signOut(scope ? { scope } : undefined);
  if (error) throw error;
}
